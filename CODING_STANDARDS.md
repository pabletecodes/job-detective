# Coding standards

## Function names: verb + noun

The noun is what the function gives back, using the words in `GLOSSARY.md`. The verb says where the answer comes from:

| Verb | Use it when the function… | Returns | Example |
|---|---|---|---|
| **find** | works something out from data it already has, with no outside calls, and may come up empty | `X \| null` | `findEmployer` |
| **collect** | asks several outside places, any of which may fail without failing the whole | `X[]`, with failures as Issues | `collectFindings` |
| **fetch** / **search** | makes one call to the outside world | what came back | `fetchPage` |
| **draft** | has the LLM produce something that isn't trusted yet | an unverified `X` | `draftReport` |
| **verify** | checks claims against Evidence, keeping, marking or dropping them | the same `X`, checked | `verifyContacts` |
| **decide** | applies a plain rule to turn facts into a label | the label | `decideStatus` |
| **build** | makes a client from settings (adapters only) | the client | `buildLLMClient` |

When none fits, agree a new verb and add it here rather than reusing one with a different meaning.
