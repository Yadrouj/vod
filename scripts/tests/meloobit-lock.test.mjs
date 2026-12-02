import test from 'node:test';
import assert from 'node:assert/strict';
import {staleMeloobitLock} from '../scrape-meloobit.mjs';
test('a crashed Meloobit worker releases its stale PID lock without waiting another hour',()=>{
  const lock={pid:1234,expiresAt:5000};
  assert.equal(staleMeloobitLock(lock,1000,()=>{throw Object.assign(new Error('dead'),{code:'ESRCH'});}),true);
  assert.equal(staleMeloobitLock(lock,1000,()=>{}),false);
  assert.equal(staleMeloobitLock(lock,1000,()=>{throw Object.assign(new Error('permission'),{code:'EPERM'});}),false);
  assert.equal(staleMeloobitLock({},1000,()=>{throw Error('must not probe an invalid PID');}),false);
  assert.equal(staleMeloobitLock(lock,5000,()=>{}),true);
});
