// Core RPG-agnostic entry & feed types.
import type { CoreBaseEntry } from "./contracts/entryPlugin";

export type CoreArticleEntry = CoreBaseEntry & {
  readonly type: "article";
  readonly system?: string;
};

export interface RssFeedEntry {
  readonly date: string;
  readonly title: string;
  readonly summary: string;
  readonly links?: readonly unknown[];
}
