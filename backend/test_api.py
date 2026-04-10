"""
test_api.py — CryptoGuard FastAPI end-to-end test.
Run with: python test_api.py  (while uvicorn is running on port 8000)
"""

import requests
import base64
import os

BASE = 'http://localhost:8000'

# Generate test files
with open('test_sample.txt', 'w') as f:
    f.write('CryptoGuard test file content ' * 100)
with open('test_sample_high.bin', 'wb') as f:
    f.write(os.urandom(50000))

# Get RSA keys from backend
r = requests.post(f'{BASE}/generate-keys')
assert r.status_code == 200, f'FAIL /generate-keys: {r.text}'
keys = r.json()
pub_key = keys['public_key']
priv_key = keys['private_key']
print('PASS: /generate-keys works')

# Test /analyze
with open('test_sample.txt', 'rb') as f:
    r = requests.post(f'{BASE}/analyze', files={'file': ('test_sample.txt', f)})
assert r.status_code == 200, f'FAIL /analyze: {r.text}'
analysis = r.json()
assert 'sensitivity' in analysis, 'FAIL: sensitivity missing from /analyze'
assert 'entropy' in analysis, 'FAIL: entropy missing from /analyze'
assert 'algorithm' in analysis, 'FAIL: algorithm missing from /analyze'
print('PASS: /analyze works, sensitivity:', analysis['sensitivity'])

# Test /encrypt with text file
with open('test_sample.txt', 'rb') as f:
    r = requests.post(f'{BASE}/encrypt',
        files={'file': ('test_sample.txt', f)},
        data={'public_key': pub_key})
assert r.status_code == 200, f'FAIL /encrypt: {r.text}'
enc_result = r.json()
assert 'enc_file_b64' in enc_result, 'FAIL: enc_file_b64 missing'
assert 'metadata' in enc_result, 'FAIL: metadata missing'
print('PASS: /encrypt works, algorithm:', enc_result['metadata']['algorithm'])

# Decode encrypted file and save
enc_bytes = base64.b64decode(enc_result['enc_file_b64'])
with open('test_sample.enc', 'wb') as f:
    f.write(enc_bytes)

# Test /decrypt
with open('test_sample.enc', 'rb') as f:
    r = requests.post(f'{BASE}/decrypt',
        files={'file': ('test_sample.enc', f)},
        data={'private_key': priv_key})
assert r.status_code == 200, f'FAIL /decrypt: {r.text}'
dec_result = r.json()
assert 'file_b64' in dec_result, 'FAIL: file_b64 missing'
assert dec_result['metadata']['integrity_ok'] == True, 'FAIL: integrity check failed'
dec_bytes = base64.b64decode(dec_result['file_b64'])
with open('test_sample_restored.txt', 'wb') as f:
    f.write(dec_bytes)
with open('test_sample.txt', 'rb') as f:
    original = f.read()
assert dec_bytes == original, 'FAIL: decrypted content does not match original'
print('PASS: /decrypt works, integrity_ok:', dec_result['metadata']['integrity_ok'])

# Test /history
r = requests.get(f'{BASE}/history')
assert r.status_code == 200, f'FAIL /history: {r.text}'
history = r.json()
assert isinstance(history, list), 'FAIL: /history should return a list'
assert len(history) >= 2, 'FAIL: history should have at least 2 entries'
print('PASS: /history works, entries:', len(history))

# Test /performance
r = requests.get(f'{BASE}/performance')
assert r.status_code == 200, f'FAIL /performance: {r.text}'
perf = r.json()
assert 'total_encrypted' in perf, 'FAIL: total_encrypted missing'
assert 'avg_encrypt_ms' in perf, 'FAIL: avg_encrypt_ms missing'
assert 'by_sensitivity' in perf, 'FAIL: by_sensitivity missing'
print('PASS: /performance works:', perf)

# Test HIGH sensitivity file
with open('test_sample_high.bin', 'rb') as f:
    r = requests.post(f'{BASE}/encrypt',
        files={'file': ('test_sample_high.bin', f)},
        data={'public_key': pub_key})
assert r.status_code == 200, f'FAIL /encrypt high: {r.text}'
high_result = r.json()
print('PASS: HIGH sensitivity file encrypted with:', high_result['metadata']['algorithm'])
assert high_result['metadata']['algorithm'] == 'AES-256-GCM', \
    f'FAIL: HIGH file should use AES-256-GCM, got {high_result["metadata"]["algorithm"]}'

# Cleanup
for fname in ['test_sample.txt', 'test_sample.enc', 'test_sample_restored.txt', 'test_sample_high.bin']:
    if os.path.exists(fname):
        os.remove(fname)

print()
print('══════════════════════════════')
print('ALL API TESTS PASSED')
print('══════════════════════════════')
