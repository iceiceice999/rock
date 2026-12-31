import base64
def as_token(data):
 return base64.urlsafe_b64encode(data) if data.startswith(b'\x80') else data
from pathlib import Path
from cryptography.fernet import Fernet
from io import BytesIO
from zipfile import ZipFile
import sys,hashlib,os
os.umask(0o077)
key=Fernet(Path(sys.argv[1]).expanduser().read_bytes())
for path in sys.argv[2:]:
 f=Path(path)
 with ZipFile(BytesIO(key.decrypt(as_token(f.read_bytes())))) as z:
  for line in z.read('SHA256SUMS').decode().splitlines():
   expected,p=line.split('  ',1)
   if '..' in Path(p).parts or Path(p).is_absolute() or hashlib.sha256(z.read(p)).hexdigest()!=expected:raise ValueError(p)
  print(f.name,len(z.namelist()),'OK')
  if os.getenv('RESTORE')=='yes':
   out=Path('restored')/f.stem;out.mkdir(parents=True,exist_ok=False)
   z.extractall(out)
