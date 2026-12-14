import { App, Editor, FuzzySuggestModal, Notice, Plugin, PluginSettingTab, requestUrl, Setting } from "obsidian";
import { fmtUsd, isValid, markdownTable, Model, parseBlock, priceWorkload, PRICES_URL, proUrl, search, slim, Table } from "./prices";

interface Data {
  table: Table | null;
  fetchedAt: number;
}

const DAY = 24 * 3600 * 1000;

export default class LlmPriceLens extends Plugin {
  data: Data = { table: null, fetchedAt: 0 };

  async onload() {
    this.data = Object.assign({ table: null, fetchedAt: 0 }, await this.loadData());

    this.registerMarkdownCodeBlockProcessor("llm-cost", async (src, el) => {
      const t = await this.table();
      if (!t) {
        el.createEl("p", { text: "LLM Price Lens: the price table could not be loaded. Check your connection and reload." });
        return;
      }
      const w = parseBlock(src);
      const { rows, missing } = priceWorkload(t, w);
      el.createEl("p", {
        cls: "llm-price-lens-caption",
        text: `${w.input.toLocaleString("en-US")} input + ${w.output.toLocaleString("en-US")} output tokens per call, ${w.calls.toLocaleString("en-US")} call${w.calls === 1 ? "" : "s"}. Prices as of ${t.generated ?? "n/a"}.`,
      });
      const table = el.createEl("table", { cls: "llm-price-lens-table" });
      const head = table.createEl("thead").createEl("tr");
      for (const h of ["Model", "Provider", "In /1M", "Out /1M", "Per call", "Total"]) head.createEl("th", { text: h });
      const body = table.createEl("tbody");
      for (const r of rows) {
        const tr = body.createEl("tr");
        tr.createEl("td", { text: r.model.name });
        tr.createEl("td", { text: r.model.provider });
        tr.createEl("td", { text: fmtUsd(r.model.input) });
        tr.createEl("td", { text: fmtUsd(r.model.output) });
        tr.createEl("td", { text: fmtUsd(r.perCall) });
        tr.createEl("td", { text: fmtUsd(r.total) });
      }
      if (missing.length) el.createEl("p", { cls: "llm-price-lens-caption", text: `Not found: ${missing.join(", ")}` });
    });

    this.addCommand({
      id: "insert-model-prices",
      name: "Insert prices for a model",
      editorCallback: async (editor: Editor) => {
        const t = await this.table();
        if (!t) return new Notice("LLM Price Lens: the price table could not be loaded.");
        new ModelPicker(this.app, t, (m) => editor.replaceSelection(markdownTable(m))).open();
      },
    });

    this.addCommand({
      id: "insert-cost-block",
      name: "Insert a cost estimate block",
      editorCallback: (editor: Editor) => {
        editor.replaceSelection("```llm-cost\nmodel: claude-sonnet-4-5, gpt-5-mini\ninput: 10k\noutput: 1k\ncalls: 100k\n```\n");
      },
    });

    this.addCommand({
      id: "refresh-prices",
      name: "Refresh the price table",
      callback: async () => {
        const t = await this.table(true);
        new Notice(t ? `LLM Price Lens: ${t.models.length} models, table of ${t.generated ?? "n/a"}.` : "LLM Price Lens: refresh failed.");
      },
    });

    this.addSettingTab(new LensSettings(this.app, this));
  }

  async table(force = false): Promise<Table | null> {
    if (!force && this.data.table && Date.now() - this.data.fetchedAt < DAY) return this.data.table;
    try {
      const r = await requestUrl({ url: PRICES_URL });
      const t = slim(r.json);
      if (!isValid(t)) throw new Error("unexpected table");
      this.data = { table: t, fetchedAt: Date.now() };
      await this.saveData(this.data);
      return t;
    } catch (_) {
      return this.data.table;
    }
  }
}

class ModelPicker extends FuzzySuggestModal<Model> {
  constructor(
    app: App,
    private t: Table,
    private pick: (m: Model) => void,
  ) {
    super(app);
    this.setPlaceholder("Model name, provider or id");
  }
  getItems(): Model[] {
    return search(this.t, "", 5000);
  }
  getItemText(m: Model): string {
    return `${m.name} · ${m.provider} · ${fmtUsd(m.input)} in / ${fmtUsd(m.output)} out · ${m.model}`;
  }
  onChooseItem(m: Model): void {
    this.pick(m);
  }
}

class LensSettings extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: LlmPriceLens,
  ) {
    super(app, plugin);
  }
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const t = this.plugin.data.table;
    new Setting(containerEl)
      .setName("Price table")
      .setDesc(t ? `${t.models.length} models, table of ${t.generated ?? "n/a"}. Refreshed once a day.` : "Not loaded yet.")
      .addButton((b) =>
        b.setButtonText("Refresh now").onClick(async () => {
          await this.plugin.table(true);
          this.display();
        }),
      );
    new Setting(containerEl)
      .setName("Prices current to the hour")
      .setDesc("LLM Prices Pro (paid, by the same publisher) adds hourly prices, the full history of every price change, and alerts when a model you use is repriced or retired.")
      .addButton((b) => b.setButtonText("Open").onClick(() => window.open(proUrl())));
  }
}
