# Why the site looks and works this way

GharSahyogi sells a monthly subscription for help at home. So the site has two jobs: let a family see quickly what it gets and what it costs, and make a decision about letting someone into the home feel safe. This page records the research behind the design, how strong it is, and what we did with it.

## The idea

The homepage opens with a large photo panel and a search bar that asks who you need and where. Service cards, three steps, our checks, questions and a closing panel follow. The founder chose this layout, and the glass panels, on 27 December 2026.

There are no star ratings, customer counts, reviews or app store buttons, because we can't show them to be true yet. When there are real reviews, they belong after the checks.

Earlier versions were a wall calendar on pale green, which the founder rejected on 26 December 2026, and then four photos that opened when chosen. The lesson from the first still holds: look at the page, and don't rely on the theory behind it.

## Glass

Glass panels blur what is behind them and have a thin bright edge. They sit only over a photo or a colour, because on white there is nothing to see through.

- Light glass carries dark text, and dark glass carries white text. Automatic checks can't measure text over a blur, so measure it against a picture of the page whenever a photo or a panel changes.
- People who ask their device for less transparency get solid panels. So do browsers that can't blur.
- Keep glass off forms, plans and dashboards, where reading matters most.

## Colour

| Colour | Where | Why |
| --- | --- | --- |
| White and plain greys | Pages and quiet surfaces | The warmth comes from the photos, so nothing around them competes. |
| Amber `#f5a623` | The main button | The brightest thing on the page that isn't a photo, so the next step is easy to find. Text on it is dark, for contrast. |
| Plum `#572145` | What you have chosen, the band for professionals and the footer | The founder chose it over the logo's green and a navy, from pictures of the same page in each. It sits well with the reds, lilacs and wood in the photos. |
| Pale plum `#fbf3f8` | Something is waiting for you | An amber button stands out on it. |
| Red `#a32a20` | Cancelling and errors | |

Research does not pick a palette. Elliot's review calls the field "nascent" and asks for caution about real-world use, because the meaning of a colour depends on where it is seen. [3] An earlier review links light colours with positive feelings [1] and strong ones with arousal [2], and we took that too literally when we washed the site in pale green. What we rely on now is simpler: pictures compared side by side, enough contrast to read, and one colour for one job. The logo keeps its green and orange.

## Layout and choice

| What the research says | What we do |
| --- | --- |
| People judge how a site looks within 50 ms, and prefer pages that are simple and familiar. [4] | One idea per section, a familiar header, and the search bar where people expect it. |
| Too many options hurt most when choices are complex and people are unsure what they want. [5] Other researchers dispute the size of this effect. [6] | The page suggests one closest plan. Comparing all of them is one link away. |
| Nearly every subscription site Baymard tested uses a side-by-side plan grid. One tester left a site that had no price on the plan page. [7] | Plans share the same rows. The price, visits and notice are on every plan, and in the form. |

## Trust and the law

- India's 2023 dark pattern guidelines name the subscription trap (making cancelling hard or hidden), drip pricing (revealing costs late) and false urgency. [8] Families cancel from their own dashboard and see their last day first. No countdowns, no "only 2 left", no plan marked "most popular" without evidence.
- Domestic workers' groups object to how background checks are sold as fear. [9] We say what each check covers and what it can't promise, and we never show a score for a person.
- A service with no published plan says so, and offers to tell the family later. The site never makes up a price.

## Type

One family, Anek, drawn in India for several Indian scripts. Headlines are heavy and narrow. Text stays at normal width. Studies find that typefaces carry a personality and that it affects first impressions [10]; we found no good evidence that a typeface makes people trust a service.

## Movement

The opening photos change every five seconds, until someone chooses a service, uses the search bar or presses pause. Most other changes take 100 to 300 ms. [11]

As a page scrolls, sections settle into place and the opening photo drifts a little slower than the text. The stylesheet ties this to the scroll position. No script listens to the wheel or the finger, so scrolling keeps the speed people are used to. Links within a page glide to their place.

With "reduce motion" on, nothing moves, and the photos stay on the first one.

## Photos

The photos are illustrative, not pictures of our professionals, and never carry a name or a caption that suggests it. Most were made with Adobe Firefly on 27 December 2026. Banners use wide ones, 1,800 by 1,400 pixels, and cards use tall ones, 1,000 by 1,286. The square ones are cut from those.

Pictures are kept on a visitor's device for a week, so a new picture needs a new file name. Look at made-up photos at full size first: one had a child with three hands.

## Limits

- We read abstracts, summaries and search results for most of these, not the full papers. The dark pattern points come from legal summaries, not the gazette, so a lawyer should check the site against the text.
- We found no study of colour or layout with Indian families choosing home help.
- The best test is still to watch five families choose a plan.

## Sources

1. Jonauskaite and Mohr (2025). [Summary](https://featuredcontent.psychonomic.org/color-me-impressed-psychology-research-links-colors-and-emotions-for-over-a-century/)
2. Wilms and Oberfeld (2018). [Abstract](https://pubmed.ncbi.nlm.nih.gov/28612080/)
3. Elliot (2015), *Frontiers in Psychology*. [Review](https://www.frontiersin.org/articles/10.3389/fpsyg.2015.00368/full)
4. Tuch and others (2012). [Google Research](https://research.google/pubs/the-role-of-visual-complexity-and-prototypicality-regarding-first-impression-of-websites-working-towards-understanding-aesthetic-judgments/)
5. Chernev, Böckenholt and Goodman (2015). [Kellogg](https://www.kellogg.northwestern.edu/academics-research/research/detail/2015/when-product-assortment-leads-to-choice-overload-a-conceptual/)
6. Discussed in a later review. [Frontiers](https://www.frontiersin.org/articles/10.3389/fpsyg.2022.800528)
7. Baymard Institute. [Digital subscriptions](https://baymard.com/blog/new-research-digital-subscription-services), [consumables subscriptions](https://baymard.com/blog/new-research-consumables-subscription-services)
8. Guidelines for Prevention and Regulation of Dark Patterns, 2023. [Vikaspedia](https://en.vikaspedia.in/viewcontent/social-welfare/social-awareness/consumer-education/the-guidelines-for-prevention-and-regulation-of-dark-patterns-2023), [Legal 500](https://www.legal500.com/intelligence/india/consumer-protection/dark-patterns-in-india)
9. The Wire. [Domestic workers' groups on hiring platforms](https://m.thewire.in/article/labour/fear-sold-as-safety-domestic-workers-groups-slam-hiring-platforms-seek-regulation)
10. Hazlett and others (2013). [Two studies](https://microsoft.com/en-us/research/uploads/prod/2021/06/Hazlett-Larson-Shaikh-Chaparo-2013-two-studies-on-how-a-typeface-congruent-with-content-can-enhance-onscreen-communication.pdf)
11. Nielsen Norman Group. [Animation duration](https://www.nngroup.com/articles/animation-duration/)
