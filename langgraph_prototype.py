import os
from typing import TypedDict, List, Annotated
import operator
from langgraph.graph import StateGraph, END

# Define the state for the LangGraph workflow
class AgentState(TypedDict):
    query: str
    creator_id: str
    chunks: List[str]
    synthesis: str
    eval_feedback: str
    retry_count: int
    boundary_passed: bool
    groundedness_passed: bool
    final_output: str

def retrieve(state: AgentState) -> AgentState:
    """Simulate retrieving chunks from the DB via MCP."""
    print(f"-> [Retrieve] Fetching chunks for query: '{state['query']}'")
    # In a real setup, this would call the `search_creator_content` MCP tool
    mock_chunks = [
        "Source: url1 (Time: 12) | Content: I usually lift weights 4 times a week.",
        "Source: url2 (Time: 45) | Content: My diet mainly consists of chicken, rice, and broccoli."
    ]
    return {"chunks": mock_chunks}

def synthesize(state: AgentState) -> AgentState:
    """Synthesize an answer using the frontier model."""
    print("-> [Synthesize] Generating answer from chunks...")
    # Cloudflare Workers AI call would go here
    # Mocking synthesis logic
    if state["retry_count"] > 0:
        synthesis = "Revised Synthesis: Based on the creator's content, they lift 4 times a week."
    else:
        # Intentionally mocking a boundary violation or ungrounded claim for testing
        synthesis = "The creator lifts 4 times a week, and you should probably do the same for your knee injury."
    return {"synthesis": synthesis}

def evaluate_groundedness(state: AgentState) -> AgentState:
    """Evaluate if the synthesis is grounded in the retrieved chunks."""
    print("-> [Eval] Checking groundedness...")
    # Cheap/fast model classification
    # Mock evaluation: let's pretend it always passes groundedness for this stub
    return {"groundedness_passed": True, "eval_feedback": ""}

def evaluate_boundary(state: AgentState) -> AgentState:
    """Evaluate if the synthesis violates the summarize-only boundary (e.g. gives personal advice)."""
    print("-> [Eval] Checking synthesis boundary...")
    # Cheap/fast model classification
    
    # Mock: Fail boundary on first attempt, pass on second
    if state["retry_count"] == 0:
        print("   [!] Boundary violation detected (personal advice).")
        return {"boundary_passed": False}
    else:
        print("   [+] Boundary check passed.")
        return {"boundary_passed": True}

def handle_fallback(state: AgentState) -> AgentState:
    """Handle repeated failures by providing raw chunks without synthesis."""
    print("-> [Fallback] Falling back to raw chunks...")
    raw_output = "I don't have enough information from this creator's content to answer that confidently. Here is what I found:\n\n"
    raw_output += "\n".join(state["chunks"])
    return {"final_output": raw_output}

def format_final(state: AgentState) -> AgentState:
    """Format the final successful output."""
    print("-> [Format] Output ready.")
    return {"final_output": state["synthesis"]}

def check_groundedness(state: AgentState) -> str:
    """Conditional edge router for groundedness."""
    if state["groundedness_passed"]:
        return "evaluate_boundary"
    if state["retry_count"] >= 2:
        return "handle_fallback"
    return "retrieve" # Informed retry

def check_boundary(state: AgentState) -> str:
    """Conditional edge router for boundary."""
    if state["boundary_passed"]:
        return "format_final"
    if state["retry_count"] >= 2:
        return "handle_fallback"
    return "synthesize" # Regenerate without re-retrieving

def increment_retry(state: AgentState) -> AgentState:
    return {"retry_count": state["retry_count"] + 1}

# Build the Graph
workflow = StateGraph(AgentState)

workflow.add_node("retrieve", retrieve)
workflow.add_node("synthesize", synthesize)
workflow.add_node("evaluate_groundedness", evaluate_groundedness)
workflow.add_node("evaluate_boundary", evaluate_boundary)
workflow.add_node("increment_retry", increment_retry)
workflow.add_node("handle_fallback", handle_fallback)
workflow.add_node("format_final", format_final)

workflow.set_entry_point("retrieve")

# Retrieve goes to Synthesize
workflow.add_edge("retrieve", "synthesize")
workflow.add_edge("synthesize", "evaluate_groundedness")

# Groundedness routes conditionally
workflow.add_conditional_edges(
    "evaluate_groundedness",
    check_groundedness,
    {
        "evaluate_boundary": "evaluate_boundary",
        "handle_fallback": "handle_fallback",
        "retrieve": "increment_retry" # Route through increment before retrying
    }
)

# Boundary routes conditionally
workflow.add_conditional_edges(
    "evaluate_boundary",
    check_boundary,
    {
        "format_final": "format_final",
        "handle_fallback": "handle_fallback",
        "synthesize": "increment_retry"
    }
)

# Increment retry routes back to appropriate node based on what failed
# (Simplified routing for the stub)
workflow.add_edge("increment_retry", "synthesize") 
workflow.add_edge("handle_fallback", END)
workflow.add_edge("format_final", END)

app = workflow.compile()

if __name__ == "__main__":
    print("=== Starting LangGraph Prototyping Harness ===")
    initial_state = {
        "query": "What is Raman's workout routine and what should I do for my knee?",
        "creator_id": "test_creator_123",
        "chunks": [],
        "synthesis": "",
        "eval_feedback": "",
        "retry_count": 0,
        "boundary_passed": False,
        "groundedness_passed": False,
        "final_output": ""
    }
    
    final_state = app.invoke(initial_state)
    print("\n=== Final Result ===")
    print(final_state["final_output"])
