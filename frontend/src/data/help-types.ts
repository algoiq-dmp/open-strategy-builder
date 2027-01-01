export type HelpCategory =
  | "getting-started"
  | "builder"
  | "ai"
  | "external"
  | "strategies"
  | "templates"
  | "compiler"
  | "versions"
  | "platform"
  | "admin"
  | "concepts";

export interface HelpSection {
  heading: string;
  body: string;
}

export interface HelpArticle {
  id: string;
  title: string;
  category: HelpCategory;
  order: number;
  keywords: string[];
  relatedTopics: string[];
  sections: HelpSection[];
}
