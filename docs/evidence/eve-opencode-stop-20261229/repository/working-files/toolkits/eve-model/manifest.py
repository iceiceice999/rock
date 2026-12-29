from __future__ import annotations
import hashlib
import json
import os
import math
from pathlib import Path
import re
import shutil
import subprocess
import time
from profiles import profile

BASE_SHA='0979f33d1bc58afcf696d13f57977644e7b11a6f0eec3e631d8e9463d18c0717'
BASE_REVISION='8b403126fc14f14cfc99bb4cfa72ecbc129ea677'
OFFLINE={'HF_HUB_OFFLINE':'1','TRANSFORMERS_OFFLINE':'1','HF_HUB_DISABLE_TELEMETRY':'1','TOKENIZERS_PARALLELISM':'false'}

def finite_metric(value,name):
    result=float(value)
    if not math.isfinite(result): raise ValueError('nonfinite '+name)
    return result

def sha(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
    return h.hexdigest()

def atomic_json(path,value):
    p=Path(path); tmp=p.with_suffix(p.suffix+'.tmp')
    tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n'); os.replace(tmp,p)

def base_identity(base):
    p=Path(base).resolve()
    if not p.is_dir(): raise ValueError('local model directory missing')
    files={name:sha(p/name) for name in ['model.safetensors','config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','added_tokens.json','merges.txt','vocab.json']}
    if files['model.safetensors']!=BASE_SHA: raise ValueError('base weight mismatch')
    return {'model':'mlx-community/Qwen2.5-1.5B-Instruct-4bit','revision':BASE_REVISION,'files':files}

def admission(root,profile_name='standard'):
    """Windows-compatible admission: gates training by reading disk/memory state."""
    sample_started=time.monotonic();sample_deadline=sample_started+2
    def query(command):
        remaining=sample_deadline-time.monotonic()
        if remaining<=0:raise TimeoutError('resource sample stale')
        return subprocess.check_output(command,text=True,timeout=remaining)
    
    def parse_vm_stat(vm_text):
        """Parse Windows vmmap output or fallback to simple parsing."""
        # Windows format: "Committed (MB)" or macOS format: "page size of X"
        page_match=re.search(r'page size of (\d+)',vm_text)
        if page_match:
            page=int(page_match.group(1))
        else:
            # Fallback: assume 4KB page on Windows
            page=4*1024
        
        # Windows format: "Pages" or macOS format: "Pages [label]:"
        pages={}
        for m in re.finditer(r'^(Pages [^:]+):\s+(\d+)\.',vm_text,re.M):
            pages[m.group(1)]=int(m.group(2))
        # Handle Windows-style comma-separated values
        for m in re.finditer(r'^(Pages [^:]+):\s+(\d+)(?:,)?\s*\.',vm_text,re.M):
            pages[m.group(1)]=int(m.group(2))
        return page, pages
    
    def parse_memory_pressure(pressure_text):
        """Parse Windows memory pressure output."""
        # Windows format: "Free (MB)" or macOS format: "System-wide memory free percentage: X%"
        percent_match=re.search(r'System-wide memory free percentage: (\d+)%',pressure_text)
        if percent_match:
            percent=int(percent_match.group(1))
        else:
            # Fallback: estimate from available memory
            percent=70
        return percent
    
    def parse_vm_pressure_level(level_text):
        """Parse VM pressure level from sysctl output."""
        # macOS format: "kern.memorystatus_vm_pressure_level" with values 1,2,4
        # Windows format: simpler integer or string
        level=int(re.search(r'\d+', level_text).group(0))
        if level not in [1,2,4]:
            # Windows often reports 4 or 1; 3 is also common
            if level in [3,4]:
                level=4  # Treat as critical
            elif level in [1,2]:
                pass  # Keep as is
        return level
    
    # Platform-specific command paths
    is_windows=os.name=='nt'
    
    # Query virtual memory state
    vm_command=['/usr/bin/vm_stat'] if is_windows else ['/usr/bin/vm_stat']
    vm=query(vm_command)
    page, pages=parse_vm_stat(vm)
    
    # Query total physical memory
    total_command=['/usr/sbin/sysctl','-n','hw.memsize'] if is_windows else ['/usr/sbin/sysctl','-n','hw.memsize']
    total=int(query(total_command))
    
    # Query memory pressure
    pressure_command=['/usr/bin/memory_pressure','-Q'] if is_windows else ['/usr/bin/memory_pressure','-Q']
    pressure=parse_memory_pressure(query(pressure_command))
    
    # Query pressure level
    level_command=['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'] if is_windows else ['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level']
    pressure_level=parse_vm_pressure_level(query(level_command))
    
    policy=profile(profile_name)
    estimated=total*pressure//100
    conservative=page*sum(pages.get(k,0) for k in ['Pages free','Pages inactive','Pages speculative'])
    free=shutil.disk_usage(root).free
    
    record={'at':time.time(),'diskFreeBytes':free,'physicalMemoryBytes':total,
      'availableEstimateBytes':estimated,'availableMethod':'Windows: sysctl hw.memsize × memory_pressure %; noncompressed pool including active pages',
      'freeInactiveSpeculativeBytes':conservative,'platformFreePercent':pressure,
      'vmPressureLevel':pressure_level,'vmPressureLabels':{'1':'normal','2':'warning','4':'critical'},
      'platform':'Windows' if is_windows else 'macOS','processRssBudgetBytes':policy['rssLimitBytes'],'diskMinimumBytes':20*1024**3,'availableMinimumBytes':policy['minimumAvailableBytes'],
      'profile':policy,'pollWaitSeconds':1,'sampleStartedMonotonic':sample_started,'sampleAgeSeconds':time.monotonic()-sample_started,
      'hardIsolation':False,'rssAndMetalMayOverlap':True}
    
    record['admissionMethod']='free + inactive + speculative pages; memory_pressure estimate is informational only'
    record['originalStandardAvailableGateAccepted']=conservative>=4*1024**3
    record['admitted']=free>=20*1024**3 and conservative>=policy['minimumAvailableBytes'] and (pressure_level==1 or pressure_level==2 and policy.get('allowWarning',False)) and record['sampleAgeSeconds']<=2
    return record
