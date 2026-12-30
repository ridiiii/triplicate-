# Triplicate

**Tell Claude about the job. Get back a quote your client can sign.**

Triplicate is a quoting app for freelancers, small agencies and trades. The customer describes a job to their own Claude. Claude writes the scope and prices from the customer's rate card and sends them to Triplicate over MCP. The customer checks and edits the quote, then shares a link. Their client picks options, asks questions and signs in the browser.

There is no AI inside Triplicate. Claude does the thinking on the customer's own plan. Triplicate stores, calculates, publishes and records.

The name comes from quote books with three carbon copies, and the app uses the same colours: **white** is your draft, **yellow** is your client's copy, **pink** is signed.

## The problem

Small service businesses lose work because quotes go out late, as a Word file or a chat message. Nobody knows whether the client opened it, and "yes" arrives as a thumbs-up with no record of what was agreed.

Claude can write a good quote, but a chat cannot give the client a live page, recalculate when they tick an option, show that they opened it, or keep a locked, signed copy.

## What it does

- **Quotes** with price lines, optional lines the client can tick, discount, tax, deposit, terms and an expiry date
- **Client page** that needs no login: choose options, see the total change, ask a question, sign or decline
- **Signed copy** with name, time and a SHA-256 fingerprint of the exact text, prices and options accepted. It is locked for everyone, Claude included
- **Rate card** that Claude reads before pricing, so it uses the customer's prices
- **Overview** with value by stage, win rate, typical time to sign, signed value by month and a list of what needs attention
- **Search, status filters, duplicate, withdraw, delete**, and a history of who changed what: you, Claude or the client
- **Clash protection:** if Claude edits a quote you have open, you are asked which version to keep. If a quote changes while the client is reading it, they must review the new version before signing

## Connect it to Claude

- **Live app:** https://triplicate-tau.vercel.app
- **MCP address:** https://triplicate-tau.vercel.app/mcp

**Claude on the web or desktop**

1. Open [your connectors](https://claude.ai/customize/connectors).
2. Choose **Add**, then **Add custom connector**.
3. Paste `https://triplicate-tau.vercel.app/mcp` and choose **Continue**. Leave the sign-in settings as they are, then choose **Add**.
4. Choose **Connect**. Log in to Triplicate (or create an account) and choose **Allow**.

The Free Claude plan allows one custom connector. On Team and Enterprise plans an Owner has to add it.

**Claude Code**

```bash
claude mcp add --transport http triplicate https://triplicate-tau.vercel.app/mcp
```

Then type `/mcp`, pick `triplicate` and sign in.

### Prompts to try

1. `Save my usual prices in Triplicate: page design 12,000 per page, copywriting 3,500 per page, booking set-up 18,000 fixed.`
2. `Quote Leena Varghese at Meridian Dental for a five-page website with online booking. Offer copywriting as an option.`
3. `Add a 5% discount to that quote and publish it.`
4. `Which quotes are waiting on clients, and has anyone asked a question?`
5. `How much have I signed this month, and what is my win rate?`

You can also give Claude a photo of a site or a pasted email and ask it to quote from that.
