import { Setting } from "obsidian";

export function addTaskStartDate(container: HTMLElement, value: string, change: (value: string) => void): void {
  new Setting(container).setName("计划开始日").setDesc("可选，和截止日期一起确定甘特图中的时间段。").addText(input => {
    input.inputEl.type = "date";
    input.setValue(value).onChange(change);
  });
}
