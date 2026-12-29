import {Notice,Platform,SecretComponent,type App} from "obsidian";
import {configureMessages,endpoint,lastMessagesUsage,messagesConfig} from "../../services/messages-analysis";

export function messagesSettings(app:App,host:HTMLElement,refresh:()=>void){
  if(!Platform.isDesktopApp||Platform.isMobile||!app.secretStorage||typeof SecretComponent!=="function")return;
  const section=host.createEl("details",{cls:"zd-project-brief"});
  let config;
  try{config=messagesConfig(app);}catch{config=null;}
  section.createEl("summary",{text:"Claude Messages API · "+(config?.model??"未启用")});
  section.createDiv({text:"仅本机项目简报和周计划。启用后优先使用官方接口，每次确认发送可能单独计费，不使用订阅登录。"});
  section.createDiv({cls:"zd-brief-hint",text:endpoint});
  section.createDiv({cls:"zd-brief-hint",text:lastMessagesUsage(app)});
  const setup=section.createDiv();
  const configure=section.createEl("button",{text:"配置独立接口",attr:{type:"button"}});
  const disable=section.createEl("button",{text:"停用并清除绑定",attr:{type:"button"}});
  disable.onclick=()=>{configureMessages(app,null);refresh();};
  const initial=config;
  configure.onclick=()=>{
    configure.disabled=true;
    const label=setup.createEl("label",{text:"完整模型 ID"});
    const model=label.createEl("input",{attr:{type:"text",placeholder:"填写已有 API 可用的完整 Claude 模型 ID"}});
    model.value=initial?.model??"";
    let secretId=initial?.secretId??"";
    setup.createDiv({text:"选择 Obsidian 密钥库中的 Anthropic API 密钥"});
    new SecretComponent(app,setup).setValue(secretId).onChange(id=>{secretId=id;});
    setup.createEl("button",{cls:"mod-cta",text:"启用官方 API（可能计费）",attr:{type:"button"}}).onclick=()=>{
      try{configureMessages(app,{model:model.value.trim(),secretId,endpoint});refresh();}
      catch{new Notice("请填写完整 Claude 模型 ID，并选择已有 API 密钥");}
    };
  };
}
