# Ask the shopper before replacing a linked bottle

A link to a particular bottle expresses a choice of size and concentration. If that SKU has been archived, silently choosing another [Variant](../../GLOSSARY.md#catalog) can change both the bottle and its price.

Keep the Fragrance visible and [require a new choice](../Architecture.md#variant-selection) before adding to the cart, even if only one active size remains. The extra step protects the shopper’s intent. A link without a SKU can use the default, and an active sold-out SKU remains selected.
