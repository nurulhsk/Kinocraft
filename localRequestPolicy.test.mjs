import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isLocalRequest} from './localRequestPolicy.mjs';
const base={host:'localhost:3000',peer:'127.0.0.1'};
for(const [name,patch,expected] of [
 ['local navigation',{},true],['same origin',{origin:'http://localhost:3000'},true],['renderer loopback',{host:'127.0.0.1:3000'},true],['mapped peer',{peer:'::ffff:127.0.0.1'},true],['rebinding host',{host:'attacker.example:3000'},false],['remote peer',{peer:'192.168.1.5'},false],['cross site',{fetchSite:'cross-site'},false],['different port',{origin:'http://localhost:3001'},false],['opaque origin',{origin:'null'},false],['missing host',{host:undefined},false],['malformed host',{host:'localhost:3000@evil.test'},false],['https mismatch',{origin:'https://localhost:3000'},false]
]) test(name,()=>assert.equal(isLocalRequest({...base,...patch}),expected));
