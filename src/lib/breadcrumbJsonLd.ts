export interface BreadcrumbCrumb {
  label: string;
  href?: string;
}

interface BreadcrumbListItem {
  "@type": "ListItem";
  position: number;
  name: string;
  item?: string;
}

interface BreadcrumbListSchema {
  "@context": "https://schema.org";
  "@type": "BreadcrumbList";
  itemListElement: BreadcrumbListItem[];
}

function resolveItemUrl(pathOrUrl: string, site: URL | string): string {
  return new URL(pathOrUrl, site).toString();
}

export function buildBreadcrumbJsonLd(
  crumbs: readonly BreadcrumbCrumb[],
  site: URL | string,
  currentPathname: string,
): BreadcrumbListSchema {
  const lastIndex = crumbs.length - 1;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => {
      const target =
        crumb.href ?? (index === lastIndex ? currentPathname : undefined);
      return target !== undefined
        ? {
            "@type": "ListItem",
            position: index + 1,
            name: crumb.label,
            item: resolveItemUrl(target, site),
          }
        : {
            "@type": "ListItem",
            position: index + 1,
            name: crumb.label,
          };
    }),
  };
}

export function serializeBreadcrumbJsonLd(
  schema: BreadcrumbListSchema,
): string {
  return JSON.stringify(schema).replace(/</g, "\\u003c");
}
