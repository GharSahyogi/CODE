# Why the site looks and works this way

GharSahyogi sells a monthly subscription for help at home. So the site has two jobs: let a family see quickly what it gets and what it costs, and make a decision about letting someone into the home feel safe. This page records the research behind the design, how strong it is, and what we did with it.

## The idea

Space comes first. Each band of a page holds one idea, and nothing beside it competes. The homepage opens with one ink drawing, a short search and one button. Then come the four services one at a time, the price builder, three steps in a sample dashboard, our four checks and a closing panel. The founder chose this "calm" design on 31 December 2026, after comparing six versions on a canvas.

There are no star ratings, customer counts, reviews or app store buttons, because we can't show them to be true yet. The sample dashboard says that its person and visits are made up.

Earlier versions were a wall calendar on pale green, four photos that opened when chosen, and glass panels over large photos. The founder set them aside as ordinary or as looking machine-made. The lesson still holds: look at the page, and don't rely on the theory behind it.

## Colour

| Colour | Where | Why |
| --- | --- | --- |
| Off-white `#fbfbf8` and `#f4f3ee` | Pages and quiet surfaces | Softer than white, so the ink drawings sit in the page. Pure white is only for the Google and Apple buttons, which must be white. |
| Tangerine `#f26b2b` | The main button | One bright thing on a quiet page. Text on it is dark, for contrast. |
| Teal `#0e4d45` | What you have chosen, and the band about our checks | Dark enough to carry pale text. |
| Cream, blush, mint and stone | One behind each service, and cream where something is waiting for you | They tell the services apart without icons. |
| Red `#a32a20` | Cancelling, errors and calling 112 | |

Nothing casts a shadow, and there are no boxes around boxes. Space, a soft surface or a very faint line sets things apart. Rounded corners are only for large panels.

Research does not pick a palette. Elliot's review calls the field "nascent" and asks for caution about real-world use, because the meaning of a colour depends on where it is seen. [3] An earlier review links light colours with positive feelings [1] and strong ones with arousal [2]. What we rely on is simpler: pictures compared side by side, enough contrast to read, and one colour for one job. The logo keeps its green and orange.

## Layout and choice

| What the research says | What we do |
| --- | --- |
| People judge how a site looks within 50 ms, and prefer pages that are simple and familiar. [4] | One idea in each band and a familiar header. |
| Too many options hurt most when choices are complex and people are unsure what they want. [5] Other researchers dispute the size of this effect. [6] | The price builder asks two or three short questions and shows one price. Every plan is listed below it on the Plans page. |
| Nearly every subscription site Baymard tested uses a side-by-side plan grid. One tester left a site that had no price on the plan page. [7] | Every plan is a line in one list, with its price, visits and notice in the same place, and in the form. |

## Trust and the law

- India's 2023 dark pattern guidelines name the subscription trap (making cancelling hard or hidden), drip pricing (revealing costs late) and false urgency. [8] Families cancel from their own dashboard and see their last day first. No countdowns, no "only 2 left", no plan marked "most popular" without evidence.
- Domestic workers' groups object to how background checks are sold as fear. [9] We say what each check covers and what it can't promise, and we never show a score for a person.
- A service with no published plan says so, and offers to tell the family later. The site never makes up a price.

## Type

Fraunces for headings, Plus Jakarta Sans for everything else, and Noto Sans Devanagari for Hindi. We serve the files ourselves, so no other company sees who visits. Prices use figures of equal width, so they line up. Hindi headings are smaller and have more room between lines, because its letters carry marks above and below. Studies find that typefaces carry a personality and that it affects first impressions [10]; we found no good evidence that a typeface makes people trust a service.

## The price builder

It offers only what the founder has published: the kind of help, how often, then how long. An answer that isn't sold together with the others is crossed out. When the founder hasn't named the kinds of help, they are read from the plans' names, such as "Baby care" in "Baby care, 4 hours" (`public/planner.js`). The price for a visit and an hour are worked out from the plan, not typed in.

## Movement and sound

Most changes take 160 to 300 ms and start fast. [11] Price digits turn like wheels. With "reduce motion" on, nothing moves.

Pressing and choosing make small wooden sounds (ruido.js, MIT). They are on until someone turns them off with the speaker in the menu, and that is remembered on the device. The file is fetched at the first press. The team's pages are silent.

## Drawings

Each service has one ink drawing of objects, never of people: blocks and a top, a cradle, a park bench and cane, and a brass stove. A key, a kettle and a stamp are used elsewhere. They are SVG files in `public/drawings`, with their letters turned into shapes, so they need no fonts.

Pictures are kept on a visitor's device for a week, so a changed picture needs a new file name.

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
