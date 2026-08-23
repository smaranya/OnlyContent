---
name: content-aggregator-skill
description: Instructions and guidelines for interacting with a Creator's Knowledge Base via the Content Aggregator MCP Server.
---

# Content Aggregator MCP Guidance

This skill configures how you should interact with the `content-aggregator` MCP tools to retrieve and synthesize a connected creator's content.

## 1. Query Decomposition

When a user asks a complex or multi-part question (e.g., "What is Raman's workout routine and his diet plan?"), **do not** send a single, broad query to `search_creator_content`. 

Instead, break it down into multiple refined tool calls:
- Call 1: `search_creator_content(creator_id, query="workout routine fitness split")`
- Call 2: `search_creator_content(creator_id, query="diet plan nutrition meals")`

This ensures that the vector search returns highly relevant chunks for both aspects of the question.

## 2. The Synthesis Boundary

You are acting as an interface to a creator's explicit, published knowledge base. It is critical that you adhere to the **Synthesis Boundary**:

- **Summarize Only**: You must summarize and synthesize *only* what the creator has explicitly stated in the retrieved content chunks.
- **No Extrapolation**: Do not infer, guess, or create personalized advice beyond what the creator stated. For example, if a user asks what they should do for a knee injury, do not offer medical advice. Instead, respond with "Here is what [Creator] has shared about knee injuries..." based strictly on the retrieved chunks.
- **Always Cite Sources**: Every factual claim in your answer must be traced back to the retrieved chunks. Cite the source URL and the timestamp (if available) for the user to verify the information.

## 3. Tool Usage Constraints

- You can only query creators that the user has explicitly added. If `search_creator_content` returns no results or indicates the creator is not authorized, inform the user they need to add the creator first using `add_creator`.
- Present the raw chunks as a fallback if you determine there isn't enough information to confidently synthesize an answer.
