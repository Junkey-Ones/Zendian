import {adviceMessage,parseAdvice,type AdviceRoute} from '@/app/projects/Advice';
import {createHash} from 'crypto';
import {lookup} from 'dns';
import type {LookupFunction} from 'net';
import {request} from 'https';
import type {Counts, PatrolAdapter, Ranking} from '@/app/projects/PatrolAnalysis';
import {parseEnvironmentVariables} from '@/core/process/env';
import {getSharedEnvironmentVariables} from '@/core/providers/providerEnvironment';
import {getClaudeProviderSettings,getClaudeModelSource} from '../settings';
import {getClaudeVisibleModelIds} from '../modelOptions';
import {resolveConnection,transportKeys,connectionFingerprint} from './connection';

// Resolve only inside the authorized socket connection. Never resolve again after checking.
const publicLookup:LookupFunction=(host,_options,done)=>{
  lookup(host,{family:4,all:true},(error,addresses)=>{
    if(error||!addresses.length||addresses.some(({address})=>!isPublicIPv4(address))){
      done(Error('Unavailable'),'',4);return;
    }
    done(null,addresses[0].address,4);
  });
};
function isPublicIPv4(address:string){
  const parts=address.split('.').map(Number);
  if(parts.length!==4||parts.some(n=>!Number.isInteger(n)||n<0||n>255))return false;
  const [a,b,c]=parts;
  return a>0&&a<224&&a!==10&&a!==127&&
    !(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&
    !(a===192&&(b===168||(b===0&&(c===0||c===2))||(b===88&&c===99)))&&
    !(a===198&&(b===18||b===19||(b===51&&c===100)))&&!(a===203&&b===0&&c===113);
}
function target(base:string){
  const match=/^https:\/\/([a-z0-9.-]+)(\/anthropic)?(?:\/v1)?\/?$/.exec(base);
  if(!match)return;
  const [,host,prefix='']=match;
  if(host.length>253||!host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))||
    !/\.[a-z]{2,}$/.test(host)||/\.(?:localhost|local|internal|lan|home|arpa|onion)$/.test(host)||
    new URL(base).hostname!==host||(host==='api.anthropic.com'&&prefix))return;
  return 'https://'+host+prefix+'/v1/messages';
}
type Settings=Record<string,unknown>;
function route(settings:Settings){
  const config=getClaudeProviderSettings(settings);
  if(!config.enabled||config.installationMethod==='wsl')return;
  const provider=parseEnvironmentVariables(config.environmentVariables);
  const shared=parseEnvironmentVariables(getSharedEnvironmentVariables(settings));
  const lines=config.environmentVariables.split(/\r?\n/).filter(line=>line.trim()&&!line.trim().startsWith('#'));
  const endpoint=target(provider.ANTHROPIC_BASE_URL??'');
  if(!endpoint||lines.length!==Object.keys(provider).length||
    Object.keys(shared).some(k=>/^(ANTHROPIC_|CLAUDE_)/i.test(k)||transportKeys.includes(k.toUpperCase()))||
    Object.keys(provider).some(k=>!/^ANTHROPIC_(BASE_URL|API_KEY|AUTH_TOKEN|MODEL|DEFAULT_(HAIKU|SONNET|OPUS|FABLE)_MODEL)$/.test(k)))return;
  const env=resolveConnection({},provider,false);
  const bearer=!!env.ANTHROPIC_AUTH_TOKEN;
  const key=env.ANTHROPIC_API_KEY||env.ANTHROPIC_AUTH_TOKEN;
  if(!key||!/^[-._~+a-zA-Z0-9/]+=*$/.test(key)||key.startsWith('sk-ant-oat'))return;
  const visible=getClaudeVisibleModelIds(getClaudeModelSource(settings));
  const models=visible.flatMap(tier=>{
    if(!['haiku','sonnet','opus','fable'].includes(tier))return [];
    const model=env['ANTHROPIC_DEFAULT_'+tier.toUpperCase()+'_MODEL'];
    if(!model||!/^[-a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model)||/^(haiku|sonnet|opus|fable|default)$/i.test(model))return [];
    return [{tier,model}];
  });
  return {models,endpoint,bearer,key,stamp:createHash('sha256').update(connectionFingerprint(env)).update(JSON.stringify([config,shared])).digest('hex')};
}

export function patrolMessage(model:string,{pending,overdue,riskCount}:Counts){
  if(![pending,overdue,riskCount].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=9999999))throw Error();
  return {model,max_tokens:48,messages:[{role:'user',content:
    'Choose the first review for these signed changes in task counts. Reply only deadline for due dates or dependency for blockers. '+JSON.stringify({pending,overdue,riskCount})}]};
}

function send({endpoint,key,bearer}:{endpoint:string;key:string;bearer:boolean},body:string,signal:AbortSignal){
  return new Promise<unknown>((resolve,reject)=>{
    const fail=()=>reject(Error('Messages unavailable'));
    const req=request(endpoint,{family:4,lookup:publicLookup,method:'POST',agent:false,rejectUnauthorized:true,signal,
      headers:{'content-type':'application/json','anthropic-version':'2023-06-01',...(bearer?{authorization:'Bearer '+key}:{'x-api-key':key})}},res=>{
      res.on('error',fail);
      if(res.statusCode!==200||!/^application\/json(?:;|$)/i.test(res.headers['content-type']??'')){
        res.destroy();fail();return;
      }
      let data='';
      res.setEncoding('utf8');
      res.on('data',chunk=>{data+=chunk;if(data.length>8192){res.destroy();fail();}});
      res.on('end',()=>{try{resolve(JSON.parse(data));}catch{fail();}});
    });
    req.on('error',fail);
    req.end(body);
  });
}

export function patrolOptions(read:()=>Settings){
  const current=()=>{try{return route(read());}catch{return undefined;}};
  const {stamp,models=[],endpoint="",bearer}=current()??{};
  async function complete(model:string,body:ReturnType<typeof patrolMessage>,limit:number,signal:AbortSignal){
      const live=current();
      if(!live||live.stamp!==stamp||signal.aborted||limit<256)throw Error();
      const result=await send(live,JSON.stringify(body),signal) as {
        model:string;type:string;role:string;stop_reason:string;content:{type:string;text:Ranking}[];
        usage:Record<string,number>};
      if(signal.aborted||current()?.stamp!==stamp)throw Error();
      const {input_tokens:input,output_tokens:output,...extra}=result.usage;
      if(![input,output].every(n=>Number.isSafeInteger(n)&&n>0)||output>body.max_tokens||input+output>limit||
        Object.entries(extra).some(([k,v])=>k.endsWith('_tokens')&&v!==0))throw Error();
      if(result.type!=='message'||result.role!=='assistant'||result.model!==model||result.stop_reason!=='end_turn'||
        !Array.isArray(result.content)||result.content.length!==1||result.content[0].type!=='text')throw Error();
      return {text:result.content[0].text,input,output};
  }
  return models.map(({tier,model}):PatrolAdapter & Required<Pick<PatrolAdapter,"analyze">> & AdviceRoute & {model:string;endpoint:string;thirdParty:boolean}=>({
    model,endpoint,thirdParty:endpoint!=='https://api.anthropic.com/v1/messages',
    provider:['Claude Code',tier,model,endpoint,bearer?'AUTH_TOKEN (Bearer)':'API_KEY (x-api-key)'].join(' · '),
    valid:()=>current()?.stamp===stamp,
    preview:items=>adviceMessage(model,items),
    async suggest(items,signal){
      const {text,input,output}=await complete(model,adviceMessage(model,items),256,signal);
      return {lines:parseAdvice(text,items.length),input,output};
    },
    async analyze(delta,limit,signal){
      const {text:ranking,input,output}=await complete(model,patrolMessage(model,delta),limit,signal);
      if(!['deadline','dependency'].includes(ranking))throw Error();
      return {ranking,input,output};
    }
  }));
}
