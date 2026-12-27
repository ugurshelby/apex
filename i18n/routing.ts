import { defineRouting } from 'next-intl/routing';
import { createNavigation } from 'next-intl/navigation';
import { createElement, type ComponentProps } from 'react';

export const routing = defineRouting({
  locales: ['en', 'tr'],
  defaultLocale: 'en',
  localePrefix: 'as-needed', // en: /season, tr: /tr/season
});

export type Locale = (typeof routing.locales)[number];

const navigation = createNavigation(routing);
export const { redirect, usePathname, useRouter, getPathname } = navigation;

/**
 * Locale-aware link without viewport prefetch. With it, one visit to a page listing dozens of drivers or
 * seasons requested every one of them, and each request is a proxy run plus possibly a render and an ISR write.
 * Pass `prefetch` explicitly where it is worth that.
 */
export function Link({ prefetch = false, ...props }: ComponentProps<typeof navigation.Link>) {
  return createElement(navigation.Link, { ...props, prefetch });
}
