-- Whether a company's reply was positive or negative. Set from the Pipeline card or the
-- company page; tints the card green/red. Null = not marked. Run after 006.

alter table companies
  add column reply_sentiment text check (reply_sentiment in ('positive', 'negative'));
