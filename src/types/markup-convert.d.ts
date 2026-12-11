declare module "jira2md" {
  const jira2md: {
    to_markdown(input: string): string;
    to_jira(input: string): string;
  };

  export default jira2md;
}

declare module "turndown-plugin-gfm" {
  export function gfm(service: unknown): void;
}
