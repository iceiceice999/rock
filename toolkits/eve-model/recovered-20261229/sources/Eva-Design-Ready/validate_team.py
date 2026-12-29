"""Python 3.9+. Check one plan without running any part of it."""
import json
import sys
from pathlib import Path

def validate(data):
    if not isinstance(data,dict) or set(data) != {'agents'}:
        return ['最上位には agents だけが必要です。']
    rows=data['agents']
    if not isinstance(rows,list) or not 1<=len(rows)<=6:
        return ['担当数は1〜6人です。']
    errors=[]
    roles=set()
    for i,row in enumerate(rows,1):
        if not isinstance(row,dict) or set(row) != {'role','goal','needs','expect','keyword','quote','work'}:
            errors.append(f'{i}人目の項目が7項目と一致しません。')
            continue
        if any(not isinstance(row[k],str) or not row[k].strip() for k in ('role','goal','expect')):
            errors.append(f'{i}人目の担当名、目的、合格条件を確認してください。')
            continue
        role=row['role'].strip()
        if role in roles:
            errors.append(f'{i}人目の担当名が重複しています。')
        roles.add(role)
        if row['work'] not in ('design','write','code','chores','search'):
            errors.append(f'{i}人目の work は未定義です。')
        if row['needs'] not in ('request','previous','all') or (i==1 and row['needs']!='request'):
            errors.append(f'{i}人目の入力元が不正です。')
        if type(row['quote']) is not bool or not isinstance(row['keyword'],str) or (row['quote'] and not row['keyword'].strip()):
            errors.append(f'{i}人目の引用条件が不正です。')
        if role=='担当名' or row['expect'].strip()=='検収条件' or row['goal'].strip()==row['expect'].strip():
            errors.append(f'{i}人目のひな型または合格条件を見直してください。')
    return errors

def main():
    if len(sys.argv)!=2:
        print('使い方   python validate_team.py plan.json')
        return 2
    try:
        data=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
    except (OSError,ValueError) as exc:
        print('JSONを読めません。',exc)
        return 1
    errors=validate(data)
    if errors:
        print(*errors,sep='\n')
        return 1
    print('基本項目を確認しました。依頼内容、禁止事項、担当間の受け渡しは別途確認してください。')
    for i,row in enumerate(data['agents'],1):
        print(i,row['role'],row['work'],row['needs'])
    return 0

if __name__=='__main__':
    sys.exit(main())
