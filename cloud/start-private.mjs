import {spawn} from 'node:child_process';
import {createPrivateGateway} from './privateGateway.mjs';
const port=Number(process.env.PORT||8080),upstreamPort=3001;
if(!Number.isInteger(port)||port<1||port>65535||port===upstreamPort)throw Error('Invalid public port');
const gateway=createPrivateGateway({publicOrigin:process.env.KINOCRAFT_CLOUD_ORIGIN,password:process.env.KINOCRAFT_CLOUD_PASSWORD,upstreamPort});
const childEnv={...process.env,PORT:String(upstreamPort),NODE_ENV:'production',KINOCRAFT_PARALLEL_RENDER:'0',KINOCRAFT_HARDWARE_ENCODE:'0'};
delete childEnv.KINOCRAFT_CLOUD_PASSWORD;
delete childEnv.KINOCRAFT_CLOUD_ORIGIN;
const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs','server.ts','--production'],{env:childEnv,stdio:'inherit'});
let closing=false;
function stop(code){if(closing)return;closing=true;gateway.close();child.kill('SIGTERM');const timer=setTimeout(()=>{child.kill('SIGKILL');process.exit(code);},5000);timer.unref();child.once('exit',()=>process.exit(code));}
child.on('error',()=>stop(1));
child.on('exit',code=>{if(!closing){gateway.close();process.exit(code||1);}});
gateway.on('error',()=>stop(1));
// Railway ingress and health probes can connect via IPv6; accept both address families.
gateway.listen({port,host:'::',ipv6Only:false},()=>console.log('Private Kinocraft gateway listening; TLS termination is required.'));
process.on('SIGTERM',()=>stop(0));process.on('SIGINT',()=>stop(0));
