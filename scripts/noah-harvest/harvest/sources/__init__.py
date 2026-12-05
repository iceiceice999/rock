"""仕入れ口。すべて読み取り専用。Tor/.onion へは接続しない。"""

from .base import Source  # noqa: F401
from .local import LocalFolderSource  # noqa: F401
