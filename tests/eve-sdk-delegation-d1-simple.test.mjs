import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syntheticA2A } from './fixtures/eve-sdk-delegation-d1/synthetic-a2a.mjs';
import { readFileSync } from 'node:fs';

test('syntheticA2A returns expected structure', async t => {
  const owner = 'eve-smith';
  const result = syntheticA2A(owner);
  
  // Check main exports
  assert.ok(result.env, 'env object exists');
  assert.ok(result.discover, 'discover function exists');
  assert.ok(result.quoteFetch, 'quoteFetch function exists');
  assert.ok(result.proof, 'proof function exists');
  assert.ok(result.bindDelegation, 'bindDelegation function exists');
  assert.ok(result.remoteFetch, 'remoteFetch function exists');
  assert.ok(result.remoteState, 'remoteState function exists');
  
  // Check env has 10 environment variables
  const expectedKeys = [
    'A2A_DELEGATION_EXECUTION_ENABLED',
    'A2A_PRICE_QUOTES_REQUIRED',
    'A2A_EGRESS_ALLOWED_ORIGINS',
    'A2A_PRICE_QUOTE_EXTENSION_URI',
    'A2A_INPUT_ENCRYPTION_KEY',
    'A2A_TRUSTED_BROKER_KEYS',
    'A2A_TRUSTED_USAGE_KEYS'
  ];
  
  for (const key of expectedKeys) {
    assert.ok(result.env[key], `${key} exists in env`);
  }
  
  // Check discover function - returns object with 'card' property
  const discovery = await result.discover();
  console.log('Card name:', discovery.card.name, 'version:', discovery.card.version);
  const cardName = discovery.card.name;
  assert.strictEqual(cardName, '合成Agent', `"${cardName}"`);
  assert.strictEqual(discovery.card.version, '1.0.0', `"${discovery.card.version}"`);
  
  // Check quoteFetch
  const message = 'Hello, A2A';
  const quoteResponse = await result.quoteFetch('https://a2a.example.com/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'GetPriceQuote',
      params: {
        message: { parts: [{ text: message }] },
        executionRequested: false,
        currency: 'USD',
        maximumBudgetMinor: 100,
        quoteRequestId: 'quote-1'
      }
    })
  });
  
  const quoteData = await quoteResponse.json();
  console.log('Quote response structure:', JSON.stringify(quoteData, null, 2));
  assert.ok(quoteData.result.priceQuote, 'priceQuote exists');
  assert.strictEqual(quoteData.result.priceQuote.requestSha256, 
    'c378e19184e50430c07a3fc0404d484657ed4d3d2a56e76b3f29d0820299ab8a', 
    'requestSha256 is correct for message');
  
  // Check proof
  const delegation = {
    id: 'delegation-1',
    parentJobId: 'job-1',
    messageId: 'msg-1',
    targetOrigin: 'https://a2a.example.com',
    targetAgentName: '合成 Agent',
    targetAgentVersion: '1.0.0',
    protocolVersion: '1.0',
    inputSha256: 'input-hash',
    budgetCurrency: 'USD',
    budgetLimitMinor: 100,
    continueWhileDeviceOffline: true,
    deadlineAt: Date.now() + 3600000,
    authorizationSha256: 'auth-hash'
  };
  
  const proof = result.proof(delegation);
  assert.ok(proof.signature, 'proof has signature');
  assert.strictEqual(proof.schema, 'rock-a2a-broker-authorization/2', 'proof schema is correct');
  
  // Check remoteFetch
  result.bindDelegation(delegation);
  const taskResponse = await result.remoteFetch(new Request('https://a2a.example.com/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'SendMessage',
      params: {
        message: { messageId: delegation.messageId }
      }
    })
  }));
  
  const taskData = await taskResponse.json();
  assert.ok(taskData.result.task, 'task exists');
  
  t.log('All syntheticA2A checks passed!');
});

test('syntheticA2A env variables are correctly formatted', async t => {
  const owner = 'eve-smith';
  const result = syntheticA2A(owner);
  
  // Check broker and provider keys
  const brokerKeys = JSON.parse(result.env.A2A_TRUSTED_BROKER_KEYS);
  assert.strictEqual(brokerKeys.length, 1, '1 broker key');
  assert.strictEqual(brokerKeys[0].publicKeyHex.length, 64, 'hex key is 64 chars');
  
  const usageKeys = JSON.parse(result.env.A2A_TRUSTED_USAGE_KEYS);
  assert.strictEqual(usageKeys.length, 1, '1 usage key');
  
  // Check input encryption key length
  const encKey = result.env.A2A_INPUT_ENCRYPTION_KEY;
  assert.strictEqual(encKey.length, 64, 'encryption key is 64 chars');
  
  // Check origin URL
  assert.strictEqual(result.env.A2A_EGRESS_ALLOWED_ORIGINS, 'https://a2a.example.com');
  
  // Check extension URI
  assert.strictEqual(result.env.A2A_PRICE_QUOTE_EXTENSION_URI, 'https://rockstar.example/extensions/a2a-price-quote/v1');
  
  t.log('Env variables formatted correctly!');
});
