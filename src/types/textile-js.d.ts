declare module "textile-js" {
  const textile: {
    convert(input: string, options?: Record<string, unknown>): string;
  };

  export default textile;
}
