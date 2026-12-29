// Local SDK stdio double. Keep only booleans, never prompts, environment values or raw arguments.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const input = require('node:readline').createInterface({input:process.stdin});
const env = process.env, args = process.argv.slice(2);
const flag = k => args.find(x=>x.startsWith(k+"="))?.slice(k.length+1) ?? (args.includes(k) ? args[args.indexOf(k)+1] : undefined);
const log = record => fs.appendFileSync(path.join(__dirname,'receipt.jsonl'),JSON.stringify(record)+'\n');
const ok = env.ANTHROPIC_BASE_URL === 'https://stub.invalid' && env.ANTHROPIC_AUTH_TOKEN === 'placeholder'
  && !env.ANTHROPIC_API_KEY && env.ANTHROPIC_DEFAULT_SONNET_MODEL === 'stub-sonnet'
  && !env.FORBIDDEN && flag('--setting-sources') === '' && args.includes('--strict-mcp-config')
  && !args.includes('--chrome') && !args.includes('--dangerously-skip-permissions');
log({ok,sonnet:flag('--model')==='sonnet',high:flag('--effort')==='high',guard:flag('--permission-mode')==='default'});
if (!ok) process.exit(2);
const session_id=randomUUID();
const emit = event => console.log(JSON.stringify({session_id,uuid:randomUUID(),...event}));
const models=[{value:'sonnet',displayName:'Sonnet',description:'stub',supportedEffortLevels:['high'],resolvedModel:'stub-sonnet'}];
let count=0;
input.on('line',line=>{
  const msg=JSON.parse(line);
  if(msg.type==='control_request'){
    const init=msg.request.subtype==='initialize';
    emit({type:'control_response',response:{subtype:'success',request_id:msg.request_id,response:init?
      {models,commands:[],agents:[],account:{},output_style:'default',available_output_styles:['default']}:{}}});
    if(init)emit({type:'system',subtype:'init',skills:[],tools:[],mcp_servers:[],model:'stub-sonnet',slash_commands:[],agents:[],plugins:[]});
  }
  if(msg.type!=='user' || !flag('--model'))return;
  const hello=JSON.stringify(msg.message.content).includes('你好');
  log({hello});
  if(!hello)process.exit(3);
  emit({...msg,isReplay:true,session_id});
  const failure=++count>1 || fs.existsSync(path.join(__dirname,'fail'));
  const usage={input_tokens:1,output_tokens:2,cache_creation_input_tokens:0,cache_read_input_tokens:0};
  const text=failure?'Not logged in · Please run /login':'本地替身已收到';
  const message={id:randomUUID(),type:'message',role:'assistant',content:[],model:failure?'<synthetic>':'stub-sonnet',usage};
  const stream=event=>emit({type:'stream_event',event,parent_tool_use_id:null});
  if(!failure){
    stream({type:'message_start',message});
    stream({type:'content_block_start',index:0,content_block:{type:'text',text:''}});
    stream({type:'content_block_delta',index:0,delta:{type:'text_delta',text:'本地替身'}});
  }
  setTimeout(()=>{
    if(!failure){
      stream({type:'content_block_delta',index:0,delta:{type:'text_delta',text:'已收到'}});
      stream({type:'content_block_stop',index:0});
      stream({type:'message_stop'});
    }
    emit({type:'assistant',message:{...message,content:[{type:'text',text}],stop_reason:'end_turn'},parent_tool_use_id:null,
      ...(failure?{error:'authentication_failed'}:{})});
    emit({type:'result',subtype:'success',is_error:failure,result:text,usage,modelUsage:{},duration_ms:20,duration_api_ms:10,
      num_turns:1,total_cost_usd:0,permission_denials:[]});
  },900);
});
