"""Runnable examples use the public SDK over actual independent TLS authorities."""
from dataclasses import asdict
import importlib.util
import json
import time
import unittest
from unittest import mock
import test_game_exchange_tls as support
from game_exchange import protocol as p
from game_exchange.exchange_gateway import ExchangeGateway
from game_exchange.exchange_signer import PublicExchangeSigner
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('owner_example',ROOT/'examples/game/owner.py');example=importlib.util.module_from_spec(spec);spec.loader.exec_module(example)

class RunnableExamples(unittest.TestCase):
    def setUp(self):
        self.late=0
        # The example reads the real clock, so its 90-day public fixtures must be
        # issued now; a fixed issue date silently expired on 2026-12-08.
        self.f=support.ExchangeTLS();self.f.start_now=int(time.time());self.f.setUp();self.addCleanup(self.f.doCleanups)
        peers={a.game.game_id:support.SimpleNamespace(asset='COIN_'+a.name.upper(),terminal_key=PublicExchangeSigner(a.game.game_authority_id,'terminal').record) for a in self.f.authorities}
        self.f.runtimes['alice'].bind_game_exchanges(peers,start_workers=False);self.workers=self.f.live_games()['alice'];self.f.server.exchange_gateway=ExchangeGateway(self.f.gateway)
        def keys(values):return [dict(asdict(k),public_key=p.b64(k.public_key)) for k in values]
        t=self.f.transports[support.A1]
        self.config={'schema':'rock-game-reference-owner-config/1','origin':t.origin,'ca_file':'os/registry/fixtures/development-ca.pem',
            'authority_id':t.authority_id,'device_ref':t.device_ref,'public_owner_token':t.token,
            'connection_keys':keys(self.f.gateway.keys.records.values()),'exchange_keys':keys(self.f.runtimes['alice']._exchanges.keys.records.values()),
            'games':[{'record':dict(asdict(a.game),scopes=list(a.game.scopes)),'proof_origin':'https://127.0.0.1:'+str(server.server_port),
                'player_session':a.public_session('alice')} for a,server in zip(self.f.authorities,self.f.game_servers)]}
    def owner(self,state):
        """The public example, with its own exchange limit observed but unchanged."""
        client=example.OwnerExample(self.config,state);exchange=client.transport.exchange
        def observed(request):
            try:return exchange(request)
            except OSError as exc:
                cause=exc.__cause__
                if isinstance(cause,TimeoutError) or str(cause)=='frame deadline expired':self.late+=1
                raise
        client.transport.exchange=observed
        return client
    def settled(self,operation,*arguments,attempts=4):
        """Repeat one public step, with its own saved keys, only after a late reply.

        The client gives a whole exchange one second. A stalled runner can pass
        that limit after the authority has committed, so the outcome is unknown,
        not failed. The product contract is to retry the same operation and key;
        the authority then returns the same receipt. Every other error, denial
        or changed receipt is raised at once. The limit and the assertions stay
        as they are; the last attempt is returned, or raises, unchanged.
        """
        for _ in range(attempts-1):
            before=self.late
            try:value=operation(*arguments)
            except OSError:
                if self.late==before:raise
                continue
            if self.late==before:return value
        return operation(*arguments)

    def test_new_client_registration_consent_quote_purchase_history_and_diagnosis(self):
        state=self.f.root/'example';client=self.owner(state)
        try:
            initial=self.settled(client.diagnose);self.assertEqual(initial['contact'],'VERIFIED_OWNER_TLS');self.assertEqual(initial['pending'],[])
            setup=self.settled(client.setup_wallet);self.assertEqual(setup['available_minor'],15000)
            for name in ('a','b'):
                game='public-game-'+name;consent=self.settled(client.connect,game);self.assertEqual(consent['binding']['game_id'],game)
                quote=self.settled(client.quote,game,'same-key');self.assertEqual(quote['binding']['total_minor'],103)
                reply=self.settled(client.approve,game,'same-key');self.assertEqual(reply['decision'],'APPROVED')
                self.workers[name].once();status=self.settled(client.status,game,'same-key');self.assertEqual(status['state'],'COMPLETED')
            self.assertEqual(client.diagnose()['pending'],[])
        finally:client.close()
        client=self.owner(state)
        try:
            self.assertEqual(self.settled(client.status,'public-game-a','same-key')['state'],'COMPLETED')
            self.assertEqual(self.settled(client.setup_wallet)['available_minor'],14794) # replay exact setup cannot recredit/re-enroll
            self.assertEqual(self.settled(client.approve,'public-game-a','same-key')['decision'],'APPROVED')
            self.assertEqual(self.f.grants['a'].balance('alice'),10)
        finally:client.close()

    def test_diagnosis_marks_cached_snapshot_unavailable_and_retains_original_pending(self):
        client=self.owner(self.f.root/'offline-example');self.addCleanup(client.close)
        self.assertEqual(self.settled(client.diagnose)['contact'],'VERIFIED_OWNER_TLS')
        self.settled(client.setup_wallet)
        self.settled(client.connect,'public-game-a')
        self.f.server.shutdown();self.f.thread.join(5);self.assertFalse(self.f.thread.is_alive())
        self.f.server.server_close();self.f.server=None
        with self.assertRaises(OSError):client.quote('public-game-a','original-offline-key')
        pending=client.sdk.pending();self.assertEqual(len(pending),1)
        self.assertEqual(pending[0]['key'],'original-offline-key')
        diagnosed=client.diagnose()
        self.assertEqual(diagnosed['contact'],'OWNER_TLS_UNAVAILABLE')
        self.assertIs(diagnosed['wallet_snapshot']['backend']['connected'],False)
        self.assertIs(diagnosed['wallet_snapshot']['backend']['stale'],True)
        self.assertEqual(diagnosed['pending'],pending);self.assertEqual(client.sdk.pending(),pending)

    def test_reply_later_than_the_client_limit_is_settled_by_the_same_key_once(self):
        client=self.owner(self.f.root/'late-example');self.addCleanup(client.close)
        self.settled(client.setup_wallet)
        runtime=self.f.runtimes['alice'];dispatch=runtime.dispatch;replies=[]
        def late(principal,request,**options):
            reply=dispatch(principal,request,**options)
            if request['op']=='game.connection.approve':
                replies.append(reply)
                # Committed, but the first acknowledgement misses the client limit.
                if len(replies)==1:time.sleep(client.transport.timeout+.2)
            return reply
        with mock.patch.object(runtime,'dispatch',late):
            consent=self.settled(client.connect,'public-game-a')
        self.assertGreaterEqual(len(replies),2)
        self.assertTrue(all(reply==replies[0] for reply in replies),replies)
        self.assertEqual(consent,replies[0]['result'])
        self.assertEqual(client.sdk.connections['public-game-a'].pending(),[])

    def test_only_a_late_reply_is_repeated(self):
        for failure,calls in ((TimeoutError('timed out'),2),(ConnectionResetError('reset'),1),(ValueError('changed receipt'),1)):
            with self.subTest(failure=failure):
                client=self.owner(self.f.root/('only-late-'+type(failure).__name__));self.addCleanup(client.close)
                seen=[]
                def step():
                    seen.append(None)
                    if len(seen)==1:client.transport.exchange({'v':1,'op':'snapshot'})
                    return 'settled'
                with mock.patch('wallet_backend.client.http.client.HTTPSConnection.getresponse',side_effect=failure):
                    if calls==2:self.assertEqual(self.settled(step),'settled')
                    else:
                        with self.assertRaises(OSError):self.settled(step)
                self.assertEqual(len(seen),calls)

if __name__=='__main__':unittest.main()
