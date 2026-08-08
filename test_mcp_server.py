import os
import unittest
from unittest.mock import AsyncMock, patch, MagicMock
import asyncio

# Need to mock os.environ before importing mcp_server if it reads it at module level,
# but our code reads it inside handle_call_tool, so it's fine.
import mcp_server
import mcp.types as types

class TestMCPServer(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # Mock the db_pool
        self.mock_pool = MagicMock()
        self.mock_conn = AsyncMock()
        
        # Setup context manager for pool.acquire()
        acquire_ctx = AsyncMock()
        acquire_ctx.__aenter__.return_value = self.mock_conn
        self.mock_pool.acquire.return_value = acquire_ctx
        
        mcp_server.db_pool = self.mock_pool
        
        # Setup default user fetch
        self.mock_conn.fetchrow.return_value = {"id": "mock_user_id"}
        
        # We need to set the MCP_USER_EMAIL for predictability
        os.environ["MCP_USER_EMAIL"] = "test_user@example.com"

    async def test_add_creator_success(self):
        # Mock creator lookup
        self.mock_conn.fetchrow.side_effect = [
            {"id": "mock_user_id"}, # users fetch
            {"id": "creator_123", "display_name": "Test Creator"} # creators fetch
        ]
        
        arguments = {"creator_handle": "test_creator"}
        result = await mcp_server.handle_call_tool("add_creator", arguments)
        
        # Ensure it tried to insert into user_creators
        self.mock_conn.execute.assert_called_once()
        self.assertIn("INSERT INTO user_creators", self.mock_conn.execute.call_args[0][0])
        self.assertEqual(result[0].text, "Successfully added creator: Test Creator (creator_123)")

    async def test_add_creator_not_found(self):
        # Mock creator lookup failing
        self.mock_conn.fetchrow.side_effect = [
            {"id": "mock_user_id"}, # users fetch
            None # creators fetch returns nothing
        ]
        
        arguments = {"creator_handle": "unknown_creator"}
        result = await mcp_server.handle_call_tool("add_creator", arguments)
        
        self.mock_conn.execute.assert_not_called()
        self.assertEqual(result[0].text, "Error: Creator 'unknown_creator' not found in the system.")

    async def test_list_my_creators(self):
        self.mock_conn.fetchrow.return_value = {"id": "mock_user_id"} # users fetch
        self.mock_conn.fetch.return_value = [
            {"id": "creator_123", "display_name": "Test Creator", "platform_type": "youtube"}
        ]
        
        result = await mcp_server.handle_call_tool("list_my_creators", {})
        
        self.assertTrue("Test Creator" in result[0].text)
        self.assertTrue("youtube" in result[0].text)

    async def test_search_creator_content_unauthorized(self):
        self.mock_conn.fetchrow.return_value = {"id": "mock_user_id"} # users fetch
        # is_authorized check
        self.mock_conn.fetchval.return_value = None 
        
        arguments = {"creator_id": "creator_123", "query": "workout"}
        result = await mcp_server.handle_call_tool("search_creator_content", arguments)
        
        self.assertTrue("You have not added creator creator_123" in result[0].text)

    async def test_search_creator_content_authorized(self):
        self.mock_conn.fetchrow.return_value = {"id": "mock_user_id"} # users fetch
        # is_authorized check returns true
        self.mock_conn.fetchval.return_value = 1 
        
        # Vector search results
        self.mock_conn.fetch.return_value = [
            {"chunk_text": "I do 100 pushups.", "source_url": "url1", "start_timestamp": 12.0}
        ]
        
        arguments = {"creator_id": "creator_123", "query": "workout"}
        result = await mcp_server.handle_call_tool("search_creator_content", arguments)
        
        self.assertTrue("Search Results:" in result[0].text)
        self.assertTrue("100 pushups" in result[0].text)
        
        # Verify query order by embedding was executed
        self.assertIn("ORDER BY embedding <=>", self.mock_conn.fetch.call_args[0][0])

if __name__ == "__main__":
    unittest.main()
