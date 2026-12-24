"""Exercise the running Debug Simulator endpoint with a one-session bearer token."""
import http.client
import json
import os
import time

TOKEN = os.environ['NOAH_MCP_TOKEN']


def request(method, params, *, token=TOKEN, origin=None, notification=False):
    data = {'jsonrpc': '2.0', 'method': method, 'params': params}
    if not notification:
        data['id'] = 1
    headers = {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token}
    if origin:
        headers['Origin'] = origin
    connection = http.client.HTTPConnection('127.0.0.1', 18765, timeout=4)
    try:
        connection.request('POST', '/mcp', json.dumps(data), headers)
        response = connection.getresponse()
        body = response.read()
        if response.status != 200:
            return response.status
        return json.loads(body)
    finally:
        connection.close()


def call(name, **args):
    response = request('tools/call', {'name': name, 'arguments': args})
    return json.loads(response['result']['content'][0]['text'])


for attempt in range(60):
    try:
        hello = request('initialize', {'protocolVersion': '2025-03-26', 'capabilities': {},
                                       'clientInfo': {'name': 'noah-check', 'version': '1'}})
        break
    except ConnectionRefusedError:
        if attempt == 59:
            raise
        time.sleep(0.25)

assert hello['result']['serverInfo']['name'] == 'noah-simulator'
assert request('notifications/initialized', {}, notification=True) == 202
assert request('tools/list', {}, token='invalid') == 401
assert request('tools/list', {}, origin='https://example.invalid') == 403
names = {tool['name'] for tool in request('tools/list', {})['result']['tools']}
assert len(names) == 11
session = call('get_debug_state')['instance_id']
stale = request('tools/call', {'name': 'reset_debug_state', 'arguments': {'instance_id': 'stale'}})
assert stale['error']['code'] == -32602
for tool, key, value in [('set_network_state', 'wifi', False), ('set_battery_state', 'plugged', False),
                         ('set_low_power_mode', 'low_power', True), ('set_thermal_state', 'hot', True)]:
    changed = call(tool, instance_id=session, **{key: value})
    assert changed[key] is value and changed['gate'] != 'ready'
    assert call('reset_debug_state', instance_id=session)['gate'] == 'ready'
assert call('mock_agent_response', instance_id=session, response='timeout')['response'] == 'timeout'
assert call('simulate_worker_failure', instance_id=session)['job']['state'] == 'worker_stopped'
assert call('restart_simulated_worker', instance_id=session)['job']['generation'] == 2
assert call('simulate_approval_wait', instance_id=session)['job']['approval_pending']
assert call('get_job_checkpoint')['job']['state'] == 'waiting_for_approval'
call('reset_debug_state', instance_id=session)
print('Simulator MCP passed: handshake, authorization, origin, instance and all 11 tools')
