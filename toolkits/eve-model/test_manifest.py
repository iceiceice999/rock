import unittest
from unittest.mock import patch

import manifest


class ManifestAdmissionTests(unittest.TestCase):
    def test_windows_fails_before_resource_sampling(self):
        with patch.object(manifest.os, 'name', 'nt'):
            with patch.object(manifest.time, 'monotonic') as clock:
                with patch.object(manifest.subprocess, 'check_output') as sample:
                    with patch.object(manifest.shutil, 'disk_usage') as disk:
                        with self.assertRaisesRegex(RuntimeError, 'unsupported on Windows'):
                            manifest.admission('unused')
                        clock.assert_not_called()
                        sample.assert_not_called()
                        disk.assert_not_called()


if __name__ == '__main__':
    unittest.main()
