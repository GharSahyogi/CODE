# Why the site looks and works this way

GharSahyogi sells a monthly subscription for help at home. So the site has two jobs: let a family see quickly what it gets and what it costs, and make a decision about letting someone into the home feel safe. This page records the research behind the design, how strong it is, and what we did with it.

## The idea

Many Indian homes tick off the days their cook, milk or newspaper came on a wall calendar in the kitchen. A subscription is the same thing: a month of days. The homepage opens with that calendar, showing the next real month. Tick a weekday and the whole column is ticked, the visits are counted, and the closest plan appears with its price.

## Colour

| Colour | Where | Why |
| --- | --- | --- |
| Pista `#dcebcf` | Page openings, footer, quiet surfaces | Light colours go with positive feelings, and green with calm ones. [1] It is also the green of a painted kitchen wall. |
| White | Anything to read, compare or fill in | Highest contrast for text. |
| Leaf `#064b32` | The main button | From the logo. One strong colour for one kind of action. |
| Orange pen `#e9611b` | Ticks and calendar edges, never text | From the logo. Warm, strong colour raises arousal [2], so it stays small and marks only what is yours. |
| Marigold `#ffc93d` | Something is waiting for you | Kept apart from the button colour, so "decide" and "press" are not confused. |
| Red `#b3261e`, `#a32a20` | Sundays; cancelling and errors | Sundays are red on Indian calendars. |

Colour theory needs care. Elliot's review calls the field "nascent" and asks for caution about real-world use, because the meaning of a colour depends on where it is seen. [3] So we use colour for jobs people can learn on the page, and never rely on a colour to create trust.

## Layout and choice

| What the research says | What we do |
| --- | --- |
| People judge how a site looks within 50 ms, and prefer pages that are simple and familiar. [4] | One idea per section, a familiar header, and one unusual thing: the calendar. |
| Too many options hurt most when choices are complex and people are unsure what they want. [5] Other researchers dispute the size of this effect. [6] | The calendar suggests one closest plan. Comparing all of them is one link away. |
| Nearly every subscription site Baymard tested uses a side-by-side plan grid. One tester left a site that had no price on the plan page. [7] | Plans share the same rows. The price, visits and notice are on every plan, and in the form. |

## Trust and the law

- India's 2023 dark pattern guidelines name the subscription trap (making cancelling hard or hidden), drip pricing (revealing costs late) and false urgency. [8] Families cancel from their own dashboard and see their last day first. No countdowns, no "only 2 left", no plan marked "most popular" without evidence.
- Domestic workers' groups object to how background checks are sold as fear. [9] We say what each check covers and what it can't promise, and we never show a score for a person.
- A service with no published plan says so, and offers to tell the family later. The site never makes up a price.

## Type

One family, Anek, drawn in India for several Indian scripts. Headlines and dates are heavy and narrow, like the numerals on a printed calendar. Text stays at normal width. Studies find that typefaces carry a personality and that it affects first impressions [10]; we found no good evidence that a typeface makes people trust a service.

## Movement

The month is ticked off once when the page opens. After that only a tap moves the pen. Most changes take 100 to 300 ms, and with "reduce motion" on everything changes at once. [11]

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
