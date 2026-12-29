import {Platform,type App} from "obsidian";
import {analysisEnvelope,digest,type AnalysisKind,type Envelope,type ModelChoice} from "./analysis-envelope";
import {analyzeWithClaudian,canAnalyzeWithClaudian,selectedAnalysisModel} from "./claudian-bridge-service";
import {clearAnalysis} from "./analysis-budget";

export const endpoint="https://api.anthropic.com/v1/messages";
const configKey="zendian:messages:local:v1";
const usageKey="zendian:messages:usage:v1";
export type MessagesConfig={model:string;secretId:string;endpoint:string};
function validConfig(c:MessagesConfig){
  return c?.endpoint===endpoint && typeof c.model==="string" && /^claude-[a-z0-9-]{3,90}$/.test(c.model)
    && typeof c.secretId==="string" && /^[a-z0-9-]{1,100}$/.test(c.secretId);
}
export function messagesConfig(app:App):MessagesConfig|null{
  if(Platform?.isMobile)return null;
  const c=app.loadLocalStorage?.(configKey);
  if(!c)return null;
  if(!validConfig(c))throw Error("请重新配置 Messages API");
  return {endpoint,model:c.model,secretId:c.secretId};
}
export function configureMessages(app:App,c:MessagesConfig|null){
  if(Platform?.isMobile || (c && !validConfig(c)))throw Error("请指定官方模型 ID 并选择 API 密钥");
  clearAnalysis(app);
  app.saveLocalStorage(configKey,c?{endpoint,model:c.model,secretId:c.secretId}:null);
}
export function lastMessagesUsage(app:App){
  const v=app.loadLocalStorage(usageKey);
  return v && Number.isSafeInteger(v.input) && Number.isSafeInteger(v.output)
    ? "上次 API 返回 · 输入 "+v.input+" / 输出 "+v.output+" tokens"+(Number.isSafeInteger(v.cacheRead)?" · 缓存读取 "+v.cacheRead:""):"";
}

export async function prepareAnalysis(app:App,kind:AnalysisKind,data:unknown,selection?:ModelChoice){
  const config=messagesConfig(app);
  const choice=config?{provider:"anthropic",model:config.model}:await selectedAnalysisModel(app,selection).catch(()=>undefined);
  const envelope=await analysisEnvelope(kind,data,choice);
  if(!config)return {envelope,config,direct:!!choice&&canAnalyzeWithClaudian(app)};
  const {system,input}=JSON.parse(envelope.text);
  const text=JSON.stringify({model:config.model,max_tokens:900,system,
    messages:[{role:"user",content:JSON.stringify(input)}]},null,2);
  if(text.length>16000)throw Error("分析材料过长，请缩小范围");
  return {config,direct:true,envelope:Object.freeze({...envelope,text,hash:await digest(text)})};
}
export type AnalysisRequest=Awaited<ReturnType<typeof prepareAnalysis>>;
export function currentRoute(app:App,request:AnalysisRequest){
  return !Platform?.isMobile && JSON.stringify(messagesConfig(app))===JSON.stringify(request.config)
    && (request.config!==null || !request.direct || canAnalyzeWithClaudian(app));
}

// No SDK, inherited agent context, redirects, retries, cookies or tool definitions.
async function postOnce(app:App,config:MessagesConfig,request:Envelope,signal:AbortSignal,valid:()=>boolean){
  const env=globalThis as unknown as {window?:{require?:NodeRequire};require?:NodeRequire};
  const load=env.window?.require??env.require;
  if(!load||!Platform?.isDesktopApp)throw Error("需要桌面端 HTTPS 支持");
  const https=load("node:https") as typeof import("node:https");
  if(await digest(request.text)!==request.hash||!valid())throw Error("请求或授权已变化");
  const body=JSON.parse(request.text);
  if(request.provider!=="anthropic"||request.model!==config.model||body.model!==config.model||
    Object.keys(body).sort().join()!=="max_tokens,messages,model,system"||body.max_tokens!==900||
    typeof body.system!=="string"||body.messages?.length!==1||body.messages[0].role!=="user"||
    typeof body.messages[0].content!=="string"||Object.keys(body.messages[0]).sort().join()!=="content,role")
    throw Error("请求与预览不一致");
  const key=app.secretStorage?.getSecret(config.secretId);
  if(!key || !/^sk-ant-api[a-zA-Z0-9_-]{20,}$/.test(key))throw Error("需要有效的 Anthropic API 密钥，不支持订阅登录令牌");
  const raw=await new Promise<string>((resolve,reject)=>{
    const fail=()=>reject(Error("Messages API 请求中断，未自动重试"));
    if(!valid())return fail();
    const req=https.request(endpoint,{method:"POST",agent:false,rejectUnauthorized:true,
      headers:{"content-type":"application/json","anthropic-version":"2023-06-01","x-api-key":key}},res=>{
      if(res.statusCode!==200){reject(Error("Messages API HTTP "+res.statusCode+"，未重试"));res.destroy();return;}
      let text="";
      res.setEncoding("utf8");
      res.on("error",fail);
      res.on("data",(s:string)=>{text+=s;if(text.length>64000){fail();res.destroy();}});
      res.on("end",()=>resolve(text));
    });
    const stop=()=>{req.destroy();fail();};
    req.on("error",fail);
    req.on("close",()=>signal.removeEventListener("abort",stop));
    signal.addEventListener("abort",stop,{once:true});
    if(!valid())return stop();
    req.end(request.text);
  });
  if(!valid())throw Error("授权或项目已变化，已丢弃结果");
  let result;
  try{result=JSON.parse(raw);}catch{throw Error("Messages API 返回格式无效");}
  const u=result?.usage;
  if(Number.isSafeInteger(u?.input_tokens)&&Number.isSafeInteger(u?.output_tokens))
    app.saveLocalStorage(usageKey,{input:u.input_tokens,output:u.output_tokens,
      cacheRead:Number.isSafeInteger(u.cache_read_input_tokens)?u.cache_read_input_tokens:undefined});
  if(result?.model!==config.model||result.type!=="message"||result.role!=="assistant"||
    result.stop_reason!=="end_turn"||result.content?.length!==1||result.content[0]?.type!=="text"||
    typeof result.content[0].text!=="string")throw Error("模型 ID、结束状态或返回格式不匹配，请使用准确模型 ID");
  return result.content[0].text as string;
}

export async function sendAnalysis(app:App,request:AnalysisRequest,signal:AbortSignal,authorized:()=>boolean,selection?:ModelChoice){
  const valid=()=>request.direct&&!signal.aborted&&authorized()&&currentRoute(app,request);
  if(!valid())throw Error("分析接口或权限已变化");
  return request.config?postOnce(app,request.config,request.envelope,signal,valid):
    analyzeWithClaudian(app,request.envelope,signal,valid,selection);
}
