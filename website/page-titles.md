# audion.energy: page titles and descriptions

Right now every page uses the same title and description. Paste these into each page's SEO settings in the site builder (often called *Page settings → SEO*, *Meta title* and *Meta description*). Titles are under 60 characters and descriptions under 160, so Google won't cut them off.

Use the same text for the social sharing fields (`og:title` / `og:description`) if the builder asks for them separately.

## `/`

**Title** (58 characters)  
Houston Oil & Gas and Industrial Video Production | Audion

**Description** (143 characters)  
Houston video production for oil & gas, energy and industrial companies: field filming, safety training, recruiting, brand videos and podcasts.

## `/what-we-do`

**Title** (55 characters)  
Video Production Services for Energy Companies | Audion

**Description** (158 characters)  
Field filming, brand and marketing videos, recruiting content, safety training programs, live events and podcasts for Houston energy and industrial companies.

## `/services/oil-gas-video-production`

**Title** (46 characters)  
Oil & Gas Video Production in Houston | Audion

**Description** (152 characters)  
H2S and confined-space certified crews filming on rigs, platforms, pipelines and plants. Marketing, recruiting, safety and project videos for oil & gas.

## `/services/safety-training-videos`

**Title** (52 characters)  
Safety Training Video Production in Houston | Audion

**Description** (157 characters)  
Safety orientation, equipment operation and OSHA compliance training videos for Houston industrial and energy companies. Build a training library that lasts.

## `/services/podcast-studio-houston`

**Title** (58 characters)  
Houston Podcast Studio & Video Podcast Production | Audion

**Description** (155 characters)  
Record audio or multi-camera video podcasts in Houston. Livestream to YouTube and LinkedIn, plus full editing and distribution. Book studio time or a tour.

## `/turnkey-production`

**Title** (56 characters)  
Conference Video Packages & Monthly Video Plans | Audion

**Description** (143 characters)  
Conference video packages from $2,500 with same-day recaps and overnight LinkedIn clips, and year-round energy content plans from $3,500/month.

## `/who-we-serve`

**Title** (59 characters)  
Industries We Serve: Oil & Gas, Energy, Industrial | Audion

**Description** (158 characters)  
Video production for upstream, midstream and downstream oil & gas, pipelines, energy services, manufacturing, distribution and renewables. Safety-ready crews.

## `/our-work`

**Title** (54 characters)  
Our Work: Energy & Industrial Video Portfolio | Audion

**Description** (122 characters)  
Watch Audion's energy and industrial videos, including work for AWS Energy Symposium, Halliburton Labs and Endress+Hauser.

## `/process`

**Title** (50 characters)  
How We Produce Videos at Industrial Sites | Audion

**Description** (136 characters)  
Our five-step process: discovery, safety and site planning, on-site filming, editing and review, delivery. Most projects take 1-6 weeks.

## `/about`

**Title** (50 characters)  
About Audion | Houston Video Production for Energy

**Description** (139 characters)  
Audion is a Houston video production and broadcast company with deep experience filming energy, industrial and safety-sensitive operations.

## `/contact`

**Title** (49 characters)  
Contact Audion | Request a Video Production Quote

**Description** (130 characters)  
Tell us about your project and get a quote. Audion, Houston, TX · info@audionllc.com · (877) 976-8337. Serving clients nationwide.

## `/schedule`

**Title** (51 characters)  
Schedule a Discovery Call | Audion Video Production

**Description** (95 characters)  
Book a free discovery call with Audion to talk through your video project, timeline and budget.

## `/blog`

**Title** (55 characters)  
Video Production Insights for Energy Companies | Audion

**Description** (124 characters)  
Articles on oil & gas video, safety training videos, energy podcasting and video marketing for Houston industrial companies.

## `/blog/podcasting-thought-leadership-energy-sector`

**Title** (56 characters)  
How Energy Companies Use Podcasts for Thought Leadership

**Description** (124 characters)  
Why energy leaders are launching branded podcasts to build authority, attract talent and win business, and how to start one.

## `/blog/safety-training-videos-industrial-operations-guide`

**Title** (60 characters)  
Safety Training Videos for Industrial Operations: Full Guide

**Description** (147 characters)  
How safety training videos improve compliance, cut incidents and help workers remember procedures, with tips for planning a training video program.

## `/blog/houston-oil-gas-video-production-investment-2025`

**Title** (58 characters)  
Why Houston Oil & Gas Companies Invest in Video Production

**Description** (131 characters)  
How Houston energy companies use video to attract talent, improve safety and build trust with customers, investors and communities.

## Also fix on the blog

- The post at `/blog/houston-oil-gas-video-production-investment-2025` is dated November 2026 but its headline says "in 2025". Change the on-page headline to match the new title above. Keep the web address as it is, so existing links don't break.
- All three posts are dated Nov 22–24. Going forward, post on a steady rhythm (once or twice a month) instead of in a batch.

# Installing robots.txt, sitemap.xml and llms.txt

All three files must open at the root of the site:

- https://www.audion.energy/robots.txt
- https://www.audion.energy/sitemap.xml
- https://www.audion.energy/llms.txt

Today each of these returns "page not found". The site runs on Created/Anything (Next.js on Vercel). Look for a place to add static or public files, or a robots/sitemap setting in the site's SEO settings. If the builder doesn't offer one, ask whoever manages the site to put the three files in the project's `public/` folder, which serves them at those addresses.

After they're live:

1. Open each address in a browser to check the file shows up as plain text.
2. In Google Search Console (search.google.com/search-console), add the site if it isn't there yet, then go to *Sitemaps* and submit `https://www.audion.energy/sitemap.xml`.
3. Do the same in Bing Webmaster Tools (bing.com/webmasters). ChatGPT search draws heavily on Bing.
4. When you add or remove a page, add or remove it in `sitemap.xml` and `llms.txt` as well.

**Important:** these files help crawlers find your pages, but most AI crawlers still can't read the pages themselves until the site sends its text as HTML instead of building it with JavaScript (fix #1 in the site review). `llms.txt` helps in the meantime because it's plain text that any AI tool can read.
