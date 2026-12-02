# Writing guidelines

These guidelines apply to developers and AI agents writing project documentation, proposals, and code comments.

## Scope

* Markdown and HTML documents, including development proposals.
* Source comments, KDoc, and comments in code examples.
* Project instructions and writing guidelines.

## Language and terminology

* Write new documents, proposals, and project instructions in Traditional Chinese. When a document has English and Traditional Chinese editions, update both together. Keep the facts, examples, requirements, and exceptions consistent. Use the sentence structure natural to each language.
* Write release notes, source comments, KDoc, and comments in code examples in English.
* Use established technical terms consistently. Retain the English term when readers need it to identify an API, setting, or control. Match interface labels and identifiers exactly.
* In Chinese prose, use full-width punctuation and corner brackets for quotations. Avoid semicolons, dashes, and middle dots. Use commas, parentheses, or a separate sentence for additional details.
* Use English punctuation in English comments and American spelling in English prose, such as “canceled,” “toward,” “color,” and “gray.” Preserve spellings in identifiers, log messages, and protocol fields, including `PurchaseOutcome.Cancelled`.
* Separate inline links from adjacent words or Chinese characters with one space. Keep full-width punctuation flush against the link.
* Preserve syntax in code, commands, URLs, paths, and markup.

## Document structure

* Open a product README with what the product does. Place SDK and platform support in the integration section. Document build restrictions where readers configure the build.
* Keep the README focused on getting started. Link to the relevant guide for detailed procedures, matching rules, and exceptions. Keep prerequisites that readers need to complete the current step beside that step.
* Give each paragraph one purpose. Separate topics with a blank line so the distinction survives Markdown rendering. When a paragraph contains multiple sentences, review each sentence boundary. Keep a cause with its consequence and an example with the point it illustrates. A period alone is not a reason to start another paragraph.
* Start a new paragraph when the reader moves to a different question, such as how to configure a rule, when it matches, or which SDK features it requires. Give setup references their own paragraph when they follow a feature description. Use a blank line so Markdown renders the paragraph break.
* Put structured JSON examples in fenced `json` blocks with quoted keys and indentation. Keep endpoint descriptions, field definitions, and exceptions in prose or tables outside the example.
* Use numbered lists for ordered steps and tables for comparisons. Add a heading when it helps readers locate a topic. Use bold sparingly and omit decorative emoji from explanatory text.
* For an intentional line break within a paragraph, use a trailing backslash or `<br>` in Markdown and `<br>` in HTML. Use ordinary newlines in code blocks.

## Technical prose

* Lead with the result, requirement, or problem. Follow with the reason when it affects a decision. Avoid repeating the conclusion.
* Use concise, professional language. Name the component, action, and observable effect. For example, “The SDK acknowledges the current revision” distinguishes synchronization from a later rule hit.
* Explain a project's origin through the technical requirement that motivated it. Remove promotional claims, conversational filler, rhetorical questions, and unnecessary metaphors.
* Preserve conditions, defaults, exceptions, and uncertainty when shortening a passage. Specify which platform, version, or build configuration a restriction applies to. Distinguish a supported configuration from one that has been tested.

## Proposals and evidence

* Describe the problem, proposed change, impact, tradeoffs, and verification in proportion to the scope of the proposal.
* Distinguish current behavior from recommendations and hypotheses. Describe implementation and testing as complete only when verified.
* Support figures and outcome claims with evidence. Summarize sources in your own words and link to them.
* State when a rule applies, what it requires, and why. Distinguish requirements from recommendations. Define a rule once and link to it elsewhere.

## Example

“This refactor will improve code quality and deliver a more elegant architecture” gives the reader no way to evaluate the change.

“Move the parsing logic shared by both entry points into one function. Before merging, verify that invalid input still returns the original error.”

## Common mistakes

* Shortening sentences while leaving unrelated topics in the same paragraph.
* Removing a qualification and turning a possibility into a guarantee.
* Applying Chinese punctuation to code or commands.
* Mixing British and American spellings in English comments, such as “cancelled” and “towards” alongside “color.”
