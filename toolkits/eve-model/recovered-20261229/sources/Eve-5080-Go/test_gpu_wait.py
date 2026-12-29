import unittest
import train

class WaitTests(unittest.TestCase):
    def test_ready(self):
        train.wait_for_gpu(lambda:(8*2**30,16*2**30),self.fail)
    def test_becomes_ready(self):
        seq=iter([3928*2**20,7*2**30,10*2**30])
        sleeps=[]
        train.wait_for_gpu(lambda:(next(seq),16*2**30),sleeps.append)
        self.assertEqual(sleeps,[10,10])
    def test_timeout(self):
        sleeps=[]
        with self.assertRaisesRegex(RuntimeError,'RESUME-EVE'):
            train.wait_for_gpu(lambda:(3926*2**20,16*2**30),sleeps.append,attempts=2)
        self.assertEqual(sleeps,[10,10])
