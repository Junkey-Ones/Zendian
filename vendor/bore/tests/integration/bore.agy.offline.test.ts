import {spawnSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {buildTargetLaunchSpec} from '@/core/process/execution-target/TargetLaunchSpec';
import {AntigravityNativeConnection} from '@/providers/antigravity/execution/AntigravityNativeConnection';

// Explicit diagnostic only. Never request an inference, grant a tool, or use a real workspace.
it.runIf(process.platform === 'darwin' && process.env.BORE_OFFLINE_ACP === '1')('checks the installed agy under a deny-network sandbox',async()=>{
  const cli=await realpath(homedir()+'/.local/bin/agy');
  if(!/^\/[a-zA-Z0-9_./-]+$/.test(cli)) throw Error('Unsupported executable path');
  const root=await mkdtemp('/private/tmp/bore-offline-');
  const home=root+'/home', cwd=root+'/workspace';
  await mkdir(home); await mkdir(cwd);
  const env={GODEBUG:'netdns=go',HOME:home,TMPDIR:home,PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'};
  const policy=`(version 1)
    (deny default)
    (import "dyld-support.sb")
    (allow process-exec process-fork sysctl-read)
    (allow network-bind network-inbound (local ip "localhost:*"))
    (allow file-read* file-map-executable (subpath "/System/Library") (subpath "/usr/lib")
      (subpath "/usr/share") (subpath "/bin") (subpath "/usr/bin") (subpath "/private/var/db/dyld")
      (literal "${cli}") (literal "/private/etc/hosts") (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random"))
    (allow file-read* file-write* (subpath "${cwd}") (subpath "${home}"))
    (allow file-write* (literal "/dev/null"))`;
  const command='/usr/bin/sandbox-exec';
  const args=['-p',policy];
  const check=(exe:string,...params:string[])=>spawnSync(command,[...args,exe,...params],{cwd,env,stdio:'ignore',timeout:5000}).status;
  try {
    await writeFile(root+'/outside','private');
    await writeFile(cwd+'/inside','synthetic');
    expect(check('/bin/cat','inside')).toBe(0);
    expect(check('/bin/cat','../outside')).toBe(1);
    expect(check('/bin/sh','-c','/bin/cat ../outside; exit $?')).toBe(1);
    expect(check('/bin/sh','-c','echo changed > ../outside')).not.toBe(0);
    expect(await readFile(root+'/outside','utf8')).toBe('private');
    const login=check(cli,'login','--status');
    console.log({login});
    expect(login).toBe(1);
    const launch=buildTargetLaunchSpec({target:{method:'host-native',platformFamily:'unix',platformOs:'macos'},
      command,args:[...args,cli,'acp'],hostCwd:cwd,env});
    const client=new AntigravityNativeConnection({launch,version:'1.0.0',requestPermission:async()=>({outcome:{outcome:'cancelled'}})});
    try {
      const response=await client.initialize();
      console.log({protocol:response.protocolVersion});
      expect(response.protocolVersion).toBe(1);
      const refused=await client.newSession({cwd,mcpServers:[]}).then(()=>false,error=>/Authentication required/i.test(String(error)));
      expect(refused).toBe(true);
      console.log({auth: 'required', prompts: 0});
    } finally { await client.shutdown(); }
  } finally { await rm(root,{recursive:true,force:true}); }
},20000);
