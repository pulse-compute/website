# Markdown rendering probe

This synthetic fixture checks rendering only. It makes no Pulse product claims.

## Nested lists

1. First step with `inline code` and a [local heading](#repeated).
   - Nested item
     - Third-level item
   - Another nested item
2. Second step

## Table

| Feature | Result |
| --- | --- |
| `code` in cells | **Readable** |
| Links | [Explicit section](#stable-explicit-id) |

## Fenced code

```typescript
const text = '<script>never execute me</script>';
if (text.length > 0) {
  console.log(text);
}
```

## Repeated

First heading.

## Repeated

Duplicate heading gets the `-1` suffix.

<a id="stable-explicit-id"></a>

## Explicit heading

The heading keeps its explicit ID in both content and the table of contents.

<a name="standalone-anchor"></a>

This standalone legacy name anchor remains addressable by ID.

## A / B — `ctx.fetch`

The old punctuation and whitespace rules remain stable.
