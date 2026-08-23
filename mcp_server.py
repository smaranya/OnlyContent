import os
import asyncpg
import asyncio
from mcp.server import Server
import mcp.types as types
from mcp.server.stdio import stdio_server

# Initialize the MCP server
server = Server("content-aggregator")

# Database connection pool
db_pool = None

async def init_db_pool():
    global db_pool
    # Initialize database connection from environment variable
    database_url = os.environ.get("DATABASE_URL", "postgres://postgres:postgres@localhost:5432/content_aggregator")
    db_pool = await asyncpg.create_pool(database_url)

async def handle_list_tools() -> list[types.Tool]:
    """
    List available tools for the MCP client.
    """
    return [
        types.Tool(
            name="search_creator_content",
            description="Search a connected creator's content chunks based on a query.",
            inputSchema={
                "type": "object",
                "properties": {
                    "creator_id": {"type": "string", "description": "The UUID of the creator."},
                    "query": {"type": "string", "description": "The search query to match against the creator's content."}
                },
                "required": ["creator_id", "query"]
            }
        ),
        types.Tool(
            name="add_creator",
            description="Add a creator to the user's active list.",
            inputSchema={
                "type": "object",
                "properties": {
                    "creator_handle": {"type": "string", "description": "The handle or URL of the creator."}
                },
                "required": ["creator_handle"]
            }
        ),
        types.Tool(
            name="list_my_creators",
            description="List the creators the user has added.",
            inputSchema={
                "type": "object",
                "properties": {},
                "required": []
            }
        )
    ]

async def handle_call_tool(name: str, arguments: dict) -> list[types.TextContent]:
    """
    Handle tool executions.
    """
    # Mock auth boundary for now: retrieve user ID via email lookup
    user_email = os.environ.get("MCP_USER_EMAIL", "default_user@example.com")
    
    async with db_pool.acquire() as conn:
        # Fetch the user's ID
        user = await conn.fetchrow("SELECT id FROM users WHERE email = $1", user_email)
        if not user:
            # Auto-create for prototyping convenience
            user_id = await conn.fetchval(
                "INSERT INTO users (email) VALUES ($1) RETURNING id", 
                user_email
            )
        else:
            user_id = user["id"]

        if name == "search_creator_content":
            creator_id = arguments.get("creator_id")
            query = arguments.get("query")
            
            # 1. Enforce Auth Boundary
            is_authorized = await conn.fetchval(
                "SELECT 1 FROM user_creators WHERE user_id = $1 AND creator_id = $2",
                user_id, creator_id
            )
            if not is_authorized:
                return [types.TextContent(type="text", text=f"Error: You have not added creator {creator_id}. Use add_creator first.")]
            
            # 2. Get embedding for the query (placeholder for Gemini Embedding 2)
            # formatted_query = f"task: search result | query: {query}"
            # query_vector = await get_gemini_embedding(formatted_query)
            query_vector = "[0.1, 0.2, 0.3]" # Mock vector for compilation
            
            # 3. Vector Search
            results = await conn.fetch(
                """
                SELECT chunk_text, source_url, start_timestamp 
                FROM content_chunks 
                WHERE creator_id = $1
                ORDER BY embedding <=> $2::vector
                LIMIT 10
                """,
                creator_id, query_vector
            )
            
            if not results:
                return [types.TextContent(type="text", text="No relevant content found for this creator.")]
                
            formatted_results = "\n\n".join(
                f"Source: {r['source_url']} (Time: {r['start_timestamp']})\nContent: {r['chunk_text']}" 
                for r in results
            )
            return [types.TextContent(type="text", text=f"Search Results:\n\n{formatted_results}")]
        
        elif name == "add_creator":
            creator_handle = arguments.get("creator_handle")
            
            # Find creator by handle/url
            creator = await conn.fetchrow(
                "SELECT id, display_name FROM creators WHERE platform_url ILIKE $1 OR platform_id ILIKE $1", 
                f"%{creator_handle}%"
            )
            
            if not creator:
                return [types.TextContent(type="text", text=f"Error: Creator '{creator_handle}' not found in the system.")]
                
            await conn.execute(
                "INSERT INTO user_creators (user_id, creator_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                user_id, creator["id"]
            )
            
            return [types.TextContent(type="text", text=f"Successfully added creator: {creator['display_name']} ({creator['id']})")]
        
        elif name == "list_my_creators":
            creators = await conn.fetch(
                """
                SELECT c.id, c.display_name, c.platform_type 
                FROM creators c
                JOIN user_creators uc ON c.id = uc.creator_id
                WHERE uc.user_id = $1
                """,
                user_id
            )
            
            if not creators:
                return [types.TextContent(type="text", text="You haven't added any creators yet.")]
                
            formatted_list = "\n".join(f"- {c['display_name']} ({c['platform_type']}, ID: {c['id']})" for c in creators)
            return [types.TextContent(type="text", text=f"Your connected creators:\n{formatted_list}")]
        
        else:
            raise ValueError(f"Unknown tool: {name}")

async def main():
    # Initialize DB pool
    await init_db_pool()
    
    # Run the server on standard I/O (default for MCP servers)
    async with stdio_server() as (read_stream, write_stream):
        await server.run(
            read_stream,
            write_stream,
            server.create_initialization_options()
        )

if __name__ == "__main__":
    asyncio.run(main())
