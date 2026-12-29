"""Shared prompt IDs and design-output checks for the GPU evaluation."""
import argparse, json, time
from pathlib import Path
from eve import verify
from corpus import ROOT,dump,load_data,validate_plan,sha

# Fixed before seeing any model outputs. Single-stage design requests.
SELECTED={'chat':(1,2,5,7,8,10,12,13),'design':(1,3,5)}
def select():
    rows=load_data()['eval']
    keep=[e for e in rows if int(e['id'][-3:]) in SELECTED[e['mode']]]
    assert len(keep)==11
    return keep

def check_design(user,text):
    try: plan=validate_plan(user,text)
    except (ValueError,KeyError,TypeError):return {'structure_ok':False}
    return {'structure_ok':True,'steps':len(plan['agents'])}

