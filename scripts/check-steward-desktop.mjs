import {execFileSync,spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
const vault="Zendian_test", base="ZD-steward-"+randomUUID();
const bridge="../Zendian_test/.obsidian/plugins/zendian/zendian-mcp.mjs";
const projectPath=base+"/A", expectedProjectId=base+"A";
const target={projectPath,expectedProjectId};
function fixture(cleanup) {
  const code=`(async()=>{const v=app.vault,b="${base}";
    if(v.getName()!=="Zendian_test") throw Error("vault");
    if(${cleanup}){
      const folder=v.getAbstractFileByPath(b);
      if(folder&&folder.children.every(f=>["A","B"].includes(f.name)&&f.children.every(h=>h.name==="项目主页.home"))) await v.trash(folder,false);
      return !v.getAbstractFileByPath(b);
    }
    await v.createFolder(b);
    for(const k of ["A","B"]){
      await v.createFolder(b+"/"+k);
      await v.create(b+"/"+k+"/项目主页.home",JSON.stringify({name:"同名虚构",projectId:b+k,schemaVersion:2,
        tasks:[{id:"1",text:"校验",completed:false,notes:"token=private-sentinel"},{id:"2",text:"受阻",completed:false,requires:["1"]}],
        workMemory:[{id:"m",state:"handoff",text:"成果"+k,reason:"验收",updatedAt:new Date().toISOString()}]}));
    }
    return true})()`;
  assert.match(execFileSync("obsidian",["vault="+vault,"eval","code="+code],{encoding:"utf8"}),/=> true/);
}
function call(name,args,denied=false,write=false){
  const r=spawnSync(process.execPath,[bridge,"--vault",vault,...write?["--write"]:[],"--call",name],{input:JSON.stringify(args),encoding:"utf8"});
  assert.equal(r.status,denied?1:0);
  if(denied) assert.match(r.stdout,/未授权|身份或授权范围|工具未开放/);
  return JSON.parse(r.stdout);
}
try {
  fixture(false);
  const cap=call("getCapabilities",{},false,true);
  assert.equal(cap.stewardVersion,1);
  assert.equal(call("getCapabilities",{}).allowManageProject,false);
  for(let i=0;i<2;i++){
    const c=call("getStewardContext",target);
    assert.equal(c.handoff.text,"成果A");
    const code=`(async()=>{
      if(app.vault.getName()!=="Zendian_test") throw Error("vault");
      const bore=app.plugins.plugins.zendian.bore;
      await bore.ready;
      const id="${expectedProjectId}",p=bore.projects;
      await bore.refreshProjects();
      for(let n=0;n<40&&(!p.get(id)||!p.get("${base}B"));n++) await new Promise(r=>setTimeout(r,50));
      if(!p.get(id)||!p.get("${base}B")) throw Error("project index timeout");
      if(p.captureScope(null).kind!=="vault") throw Error("unexpected default scope");
      if(p.get(id)?.path!=="${projectPath}"||p.get(id).name===p.get("${base}B")?.name) throw Error("project mismatch");
      // A synthetic conversation only. The production plugin, project gateway and approval modal stay real.
      const host={projects:p,getConversationSummary:key=>key==="${base}-fixture"?{projectId:id}:null};
      const messages=new bore.sessionMessaging.constructor({blockUnattended:true,getHost:()=>host,
        getActiveConversationId:()=>null,refreshModelControls:()=>{}});
      const binding=messages.bindSessionTools("${base}-fixture");
      const signal=new AbortController().signal;
      try{
        const leave=binding.enterScope(p.captureScope(id),signal);
        const context=await binding.port.stewardContext(signal);
        const candidate={expectedRevision:context.version,reason:"${base}",completeTaskId:"1",
          changesJson:JSON.stringify([{kind:"memory",state:"decision",text:"虚构决定",reason:"仅验证拒绝"},
            {kind:"stage",state:"current",text:"复核",reason:"拒绝测试"}])};
        if(await binding.port.projectChange(candidate,signal).then(()=>true,()=>false)) throw Error("noninteractive write");
        leave();
        if(${i===0&&cap.allowManageProject&&cap.allowManageTasks}){
          const controller=new AbortController();
          const release=binding.enterScope(p.captureScope(id),controller.signal,true);
          await binding.port.stewardContext(signal);
          const draft=await binding.port.projectChange(candidate,signal);
          if(draft.id!==id||draft.path!=="${projectPath}"||draft.changes.length!==2||draft.completeTask.id!=="1") throw Error("draft mismatch");
          const visible=()=>Array.from(document.querySelectorAll(".zendian-shared-modal .zd-confirm-message"))
            .filter(el=>el.textContent.includes("${base}")&&el.textContent.includes("虚构决定"));
          const pending=binding.port.projectChange({draftId:draft.draftId},signal).then(()=>true,()=>false);
          for(let n=0;n<120&&!visible().length;n++) await new Promise(r=>setTimeout(r,10));
          const count=visible().length;
          controller.abort();
          const approved=await pending;
          release();
          if(count!==1||approved||visible().length) throw Error("approval cancellation mismatch "+count);
          const after=await p.captureScope(id).read();
          if(after.version!==context.version||after.decisions.length||after.actions[0]?.id!=="1") throw Error("unexpected mutation");
        }
        const denied=await binding.port.stewardContext(signal).then(()=>false,()=>true);
        return JSON.stringify([context.projectId,context.handoff.text,context.version,context.actions.map(t=>t.id),denied]);
      }finally{binding.dispose();await messages.dispose()}
    })()`;
    const output=execFileSync("obsidian",["vault="+vault,"eval","code="+code],{encoding:"utf8"});
    const line=output.split("\n").find(l=>l.startsWith("=> ["));
    assert.ok(line,output.split("\n").filter(l=>/^(Error|=>|TypeError)/.test(l)).join(" ").slice(0,180)||"No CLI response");
    assert.deepEqual(JSON.parse(line.slice(3)),
      [c.projectId,c.handoff.text,c.version,c.actions.map(t=>t.id),true]);
    if(!i&&cap.allowManageProject&&cap.allowManageTasks) console.log("✓ 同一审批框显示组合变更，停止后关闭，项目版本和任务未变");
    assert.doesNotMatch(JSON.stringify(c),/成果B|private-sentinel/);
    assert.equal(c.actions.length,1);
    assert.equal(c.actions[0].id,"1");
    assert.equal(c.allowed.manageTasks,false);
    if(!i){
      const args={...target,version:c.version,reason:"测试",completeTaskId:"1",changes:[
        {kind:"memory",text:"测试",state:"decision",reason:"测试"},
        {kind:"stage",text:"复核",state:"current",reason:"校验已完成"}
      ]};
      call("previewProjectChange",args,true);
      if(cap.allowManageProject&&cap.allowManageTasks){
        const preview=call("previewProjectChange",args,false,true);
        assert.equal(preview.changes.length,2);
        assert.equal(preview.completeTask.id,"1");
      }
    }
  }
  call("getStewardContext",{...target,projectPath:base+"/B"},true);
  console.log("✓ 内建工具与外部 MCP 一致，执行结束拒读，两次独立 CLI 读取、同名隔离、受阻排除、拒写");
}finally{fixture(true);console.log("✓ 样本已移入回收站");}
