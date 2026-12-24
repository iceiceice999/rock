"""Cross-check a battery interval against a prior team receipt and the sensor window."""
import json
from math import isqrt
from pathlib import Path
import sys

before, after, sensor = (json.loads(Path(p).read_text()) for p in sys.argv[1:4])
assert after['receipt']==before['receipt']+1
for name,suffix in [('compute','-C'),('focus','-T')]:
    assert before[name]['agent_id']==after[name]['agent_id']==sensor['agent_id']+suffix
    assert before[name]['running'] and after[name]['running']
count=sensor['usb_inactive_samples']
assert count>0 and not sensor['errors']
assert round(sensor['sum']/sensor['count'],3)==sensor['mean']
t=after['focus']['usb_inactive_ticks']-before['focus']['usb_inactive_ticks']
c=after['compute']['usb_inactive_checked']-before['compute']['usb_inactive_checked']
assert t==count and c==32*count
end=after['compute']['checked']+1
primes=[n for n in range(2,end+1) if all(n%i for i in range(2,isqrt(n)+1))]
assert len(primes)==after['compute']['primes'] and primes[-1]==after['compute']['largest_prime']
print('OFFLINE sensor, focus, checked:',count,t,c,'total primes, largest:',len(primes),primes[-1])
