export interface BreadcrumbCrumb {
  label: string;
  href?: string;
}

interface BreadcrumbListItem {
  "@type": "ListItem";
  position: number;
  name: string;
  item: string;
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
  const linkedCrumbs = crumbs.filter(
    (crumb, index) => index === lastIndex || Boolean(crumb.href),
  );
  const lastLinkedIndex = linkedCrumbs.length - 1;

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: linkedCrumbs.map((crumb, index) => {
      const target =
        index === lastLinkedIndex
          ? (crumb.href ?? currentPathname)
          : (crumb.href as string);
      return {
        "@type": "ListItem",
        position: index + 1,
        name: crumb.label,
        item: resolveItemUrl(target, site),
      };
    }),
  };
}

export function serializeBreadcrumbJsonLd(
  schema: BreadcrumbListSchema,
): string {
  return JSON.stringify(schema).replace(/</g, "\\u003c");
}
