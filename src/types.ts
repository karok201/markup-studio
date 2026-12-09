export const DOC_TYPES = ["md", "jira", "redmine"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export interface DocMeta {
  id: string;
  title: string;
  type: DocType;
  created: string;
  updated: string;
}

export interface Doc extends DocMeta {
  content: string;
}

export function isDocType(value: string): value is DocType {
  return (DOC_TYPES as readonly string[]).includes(value);
}
