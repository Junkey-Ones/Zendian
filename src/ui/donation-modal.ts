import type { App } from "obsidian";
import type { ContentPanels } from "./popout-form";
import { createContentPanel } from "./content-panel";
import wechatImage from "../../assets/donation/wechat.png";
import alipayImage from "../../assets/donation/alipay.jpg";

export type DonationChannel = "wechat" | "alipay";

interface DonationChannelConfig {
  title: string;
  subtitle: string;
  image: string;
  alt: string;
}

const DONATION_CHANNELS: Record<DonationChannel, DonationChannelConfig> = {
  wechat: {
    title: "微信赞赏",
    subtitle: "请使用微信扫描下方二维码",
    image: wechatImage,
    alt: "ZENdian 微信赞赏码",
  },
  alipay: {
    title: "支付宝赞赏",
    subtitle: "请使用支付宝扫描下方二维码",
    image: alipayImage,
    alt: "ZENdian 支付宝赞赏码",
  },
};

export function openDonation(app: App, panels: ContentPanels, trigger: HTMLElement, channel: DonationChannel, newWindow: boolean) {
  const config = DONATION_CHANNELS[channel];
  void panels.open(app, {
    key: "donation-" + channel, title: config.title, trigger, newWindow,
    size: { width: 364, height: 552 },
    render: (root, close) => {
      const { panel, main, actions } = createContentPanel(root, {
        title: config.title, subtitle: config.subtitle, icon: "heart", actions: true,
      });
      panel.addClass("zd-donation");
      const frame = main.createDiv("zendian-donation-image-frame");
      const image = frame.createEl("img", {
        cls: "zendian-donation-image", attr: { src: config.image, alt: config.alt, loading: "eager", decoding: "async" },
      });
      image.draggable = false;
      main.createEl("p", { cls: "zendian-donation-footnote", text: "赞赏完全自愿，不影响任何功能、更新或技术支持。付款前请核对收款信息。" });
      const done = actions!.createEl("button", { text: "关闭" });
      done.onclick = close;
      done.focus();
      window.setTimeout(() => {
        const doc = done.ownerDocument;
        if (done.isConnected && doc.activeElement === doc.body) done.focus();
      }, 160);
    },
  });
}
