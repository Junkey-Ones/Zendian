import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const pathSource=fs.readFileSync('src/utils/project-path.ts','utf8');
const pathJs=ts.transpileModule(pathSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const pathModule={exports:{}};
new Function('module','exports',pathJs)(pathModule,pathModule.exports);
const {isPortableProjectPath,projectFileStem}=pathModule.exports;
for(const name of ['../跨目录/名称','CON','NUL.txt','...','包含\n换行','😀'.repeat(100),'']) {
  const stem=projectFileStem(name);
  assert(!stem.includes('/'));
  assert(isPortableProjectPath(stem+'.md'));
}
const source=fs.readFileSync('src/homepage/services/ExportService.ts','utf8');
const ast=ts.createSourceFile('ExportService.ts',source,ts.ScriptTarget.Latest,true);
const service=ast.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='ExportService');
const methods=['exportToFile','generateCsvReport','generateMarkdownReport','generateJsonReport'].map(name=>service.members.find(node=>node.name?.getText(ast)===name).getText(ast)).join('\n');
const js=ts.transpileModule(`class Harness { ${methods} }; return Harness;`,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const Harness=new Function('Notice','isPortableProjectPath',js)(class {},isPortableProjectPath);
const h=new Harness();
const disk=new Map([['项目',''],['项目/报告.md','用户保留的报告']]);
h.app={vault:{adapter:{exists:async path=>disk.has(path),mkdir:async path=>disk.set(path,'')},create:async(path,text)=>{if(disk.has(path))throw Error('exists');disk.set(path,text);}}};
h.exportProjectReport=async()=> '新报告';
await h.exportToFile('项目','项目/报告.md');
await h.exportToFile('项目','项目/报告.md');
assert.equal(disk.get('项目/报告.md'),'用户保留的报告');
assert.equal(disk.get('项目/报告_1.md'),'新报告');
assert.equal(disk.get('项目/报告_2.md'),'新报告');
await assert.rejects(()=>h.exportToFile('项目','项目/../外部.md'),/输出路径/);
await assert.rejects(()=>h.exportToFile('项目','其他项目/报告.md'),/输出路径/);
const csv=await h.generateCsvReport({tasks:[{text:'任务,"引号"\n第二行',completed:false,tags:['标签,逗号','"双引号"']}],deliverables:[{name:'交付,名称',path:'目录/a,b.txt',status:'done'}]},{});
assert(csv.includes('"任务,""引号""\n第二行"'));
assert(csv.includes('"标签,逗号;""双引号"""'));
assert(csv.includes('"交付,名称","已完成","目录/a,b.txt"'));
const planned = { name: '排期', tasks: [{ text: '计划', completed: false, startDate: '2026-12-30', due: '2027-01-02' }], deliverables: [] };
const options = { includeTimeline: false, includeStats: false };
const planCsv = await h.generateCsvReport(planned, options);
assert(planCsv.includes('计划开始日期'));
assert(planCsv.includes('"2027-01-02","","2026-12-30"'));
assert((await h.generateMarkdownReport('项目', planned, options)).includes('(开始: 2026-12-30) (截止: 2027-01-02)'));
assert.equal(JSON.parse(await h.generateJsonReport('项目', planned, options)).tasks[0].startDate, '2026-12-30');
console.log('✓ Markdown、CSV 与 JSON 报告保留跨年计划开始日');
console.log('✓ 显示名称不会成为导出路径，重复报告不覆盖，CSV 文本、标签和路径统一转义');

// Exercise the production menu callbacks without touching the user's vault.
{
  const viewSource = fs.readFileSync('src/homepage/ProjectConsoleView.ts','utf8');
  const tree = ts.createSourceFile('ProjectConsoleView.ts',viewSource,ts.ScriptTarget.Latest,true);
  const view = tree.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text==='ProjectConsoleView');
  const menuMethods = view.members.filter(node=>['captureExportTarget','showProjectActions'].includes(node.name?.getText(tree)));
  const compiled = ts.transpileModule(`class Console { ${menuMethods.map(node=>node.getText(tree)).join('\n')} };return Console;`,
    {compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
  let menu;
  class Menu {
    rows = new Map();
    setUseNativeMenu(){return this;}
    setParentElement(){return this;}
    addSeparator(){}
    addItem(build){
      let title;
      build({setTitle(value){title=value;return this;},setIcon(){return this;},onClick:callback=>this.rows.set(title,callback)});
    }
    onHide(callback){this.hide=callback;}
    showAtPosition(){menu=this;}
  }
  const Console=new Function('Menu','Notice','computeArchiveTargetPath',compiled)(Menu,class {},()=>true);
  const calls=[],file={path:'项目/项目主页.home'};
  const panel=Object.assign(new Console(),{
    app:{vault:{getAbstractFileByPath:()=>file}},file,projPath:'项目',fileEpoch:1,data:{projectId:'A'},
    exportProject:format=>calls.push(format),openPackageExport:()=>calls.push('package'),
  });
  const anchor={isConnected:true,ownerDocument:{activeElement:{}},getAttribute(){},setAttribute(){},getClientRects:()=>[{}],getBoundingClientRect:()=>({})};
  panel.showProjectActions(anchor);
  assert.deepEqual([...menu.rows.keys()],['项目属性','导出 Markdown 报告','导出 JSON 数据','导出 CSV 表格','导出项目迁移包…','归档项目']);
  const pick=menu.rows.get('导出 JSON 数据');
  menu.hide();pick();pick();
  assert.deepEqual(calls,['json']);
  panel.showProjectActions(anchor);
  panel.fileEpoch++;
  menu.rows.get('导出 CSV 表格')();
  panel.showProjectActions(anchor);
  panel.data.projectId='B';
  menu.rows.get('导出项目迁移包…')();
  panel.showProjectActions(anchor);
  menu.hide();await Promise.resolve();
  menu.rows.get('导出 Markdown 报告')();
  assert.deepEqual(calls,['json']);
  await assert.rejects(()=>h.exportToFile('项目','项目/过期.md',{},()=>false),/已变化/);
  assert(!disk.has('项目/过期.md'));
  console.log('✓ 项目更多四种导出直达、选择只执行一次、取消/换页/换身份/写入前失效不导出');
}
