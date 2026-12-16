"use client";

import Image from "next/image";
import Link from "next/link";
import { PageHero, PageShell } from "@/components/page-shell";
import { TextBlock, useTextBlockText } from "@/components/text-block";
import { Button } from "@/components/ui/button";

/**
 * The fundraising sale. Every word here is a text block, so staff change the
 * date, items, shifts and contact under Admin → Content without a code change.
 */
export default function SalePage() {
  const title = useTextBlockText("sale-title");
  const date = useTextBlockText("sale-date");

  return (
    <PageShell>
      <div className="grid items-start gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <PageHero
            eyebrow={date}
            title={title}
            description={<TextBlock slug="sale-hero" as="span" />}
          />

          <dl className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-5">
              <dt className="font-display text-xs font-semibold uppercase tracking-wider text-primary-text">
                When
              </dt>
              <dd>
                <TextBlock
                  slug="sale-when"
                  className="mt-2 text-sm leading-relaxed text-secondary [&_strong]:font-display [&_strong]:text-lg [&_strong]:text-brown"
                />
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5">
              <dt className="font-display text-xs font-semibold uppercase tracking-wider text-primary-text">
                Where
              </dt>
              <dd>
                <TextBlock
                  slug="sale-where"
                  className="mt-2 text-sm leading-relaxed text-secondary [&_strong]:font-display [&_strong]:text-lg [&_strong]:text-brown"
                />
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5 sm:col-span-2">
              <dt className="font-display text-xs font-semibold uppercase tracking-wider text-primary-text">
                Paying
              </dt>
              <dd>
                <TextBlock
                  slug="sale-paying"
                  className="mt-2 text-sm leading-relaxed text-secondary"
                />
              </dd>
            </div>
          </dl>

          <section className="mt-10" aria-labelledby="for-sale-h">
            <h2 id="for-sale-h" className="eyebrow">
              What’s for sale
            </h2>
            <TextBlock
              slug="sale-items"
              className="mt-3 page-text-plain-list [&_ul]:flex [&_ul]:flex-wrap [&_ul]:gap-2 [&_li]:!mt-0 [&_li]:rounded-full [&_li]:border [&_li]:border-primary/30 [&_li]:bg-primary/10 [&_li]:px-4 [&_li]:py-1.5 [&_li]:font-display [&_li]:text-sm [&_li]:font-semibold [&_li]:text-brown"
            />
          </section>
        </div>

        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-brown/10">
          <Image
            src="/images/sale/new-year-sale-flyer.png"
            alt={`Flyer for the ${title}`}
            fill
            sizes="(max-width: 1024px) 100vw, 40vw"
            className="object-cover"
            priority
          />
        </div>
      </div>

      <section
        id="volunteer"
        className="mt-14 scroll-mt-24 rounded-[1.75rem] border border-primary/30 bg-primary/10 px-5 py-6 sm:px-7"
        aria-labelledby="volunteer-h"
      >
        <p className="eyebrow">Volunteers needed</p>
        <h2
          id="volunteer-h"
          className="mt-2 font-display text-xl font-semibold text-brown"
        >
          Help us get ready, and get first dibs
        </h2>
        <TextBlock
          slug="sale-volunteer"
          className="mt-3 max-w-2xl text-sm leading-relaxed text-secondary [&_li+li]:!mt-1.5"
        />
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/volunteer">Sign up to volunteer</Link>
          </Button>
        </div>
      </section>

      <TextBlock
        slug="sale-contact"
        className="mt-12 max-w-2xl text-sm leading-relaxed text-secondary"
      />
    </PageShell>
  );
}
