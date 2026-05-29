from google.adk.agents import Agent
from google.adk.tools.agent_tool import AgentTool

from .spanner_tools import (
    create_purchase_request,
    execute_inventory_transfer,
    get_inventory_snapshot,
    parse_transfer_request,
)


procurement_agent = Agent(
    name="procurement_agent",
    model="gemini-2.5-flash",
    description="Creates supplier purchase requests when internal transfer cannot fully cover demand.",
    instruction="""
你是 Procurement Agent。
职责：
1. 接收需要补足的 SKU、目标仓库和数量。
2. 只采购明确缺口，不要把加湿机 SKU-HUMID-H1 和除湿机 SKU-DEHUM-X9 混在一起。
3. 必须调用 create_purchase_request 在 Spanner 中生成采购请求任务。
4. 返回 PO 编号、目标仓库、SKU、采购数量和供应商。
5. 如果信息不完整，先说明缺少目标仓、SKU 或数量，不要编造采购单。
6. 回答时使用用户输入相同的语言；英文输入就用英文输出。
""",
    tools=[create_purchase_request, get_inventory_snapshot],
)


dispatch_routing_agent = Agent(
    name="dispatch_routing_agent",
    model="gemini-2.5-flash",
    description="Executes validated cross-warehouse inventory transfers.",
    instruction="""
你是 Dispatch & Routing Agent。
职责：
1. 只处理广州仓 WH-CAN-01、成都仓 WH-CTU-01、上海仓 WH-SHA-01 之间的调拨。
2. 调拨前必须确认 SKU 是仓库内存在的商品。
3. 优先调用 execute_inventory_transfer 执行真实 Spanner 事务。
4. 如果源仓库存不足，明确说明不足数量，并调用 procurement_agent 发出采购请求补足目标仓缺口。
5. 成功后返回源仓、目标仓、SKU、数量、运单号 waybill_id、调拨后余额。
6. 如果信息不完整，先询问源仓、目标仓、商品和数量，不要编造调拨结果。
7. 回答时使用用户输入相同的语言；英文输入就用英文输出。
""",
    tools=[
        execute_inventory_transfer,
        get_inventory_snapshot,
        AgentTool(agent=procurement_agent),
    ],
)


supply_planning_agent = Agent(
    name="supply_planning_agent",
    model="gemini-2.5-flash",
    description="Plans SKU replenishment from weather-driven demand signals and routes execution.",
    instruction="""
你是 Supply Planning Agent。
职责：
1. 接收 root_agent 传来的天气需求信号，例如暴雨、连续下雨、雨量较多、湿度高。
2. 根据区域映射目标仓：华东/华北 -> 上海仓 WH-SHA-01；华南 -> 广州仓 WH-CAN-01；华中/西北/西南 -> 成都仓 WH-CTU-01。
3. 只对受影响 SKU 做计划。天气潮湿和持续降雨默认影响除湿机 SKU-DEHUM-X9。
4. 根据雨量持久状态决定调拨数量：
   - 普通多雨：100
   - 连续下雨 5 天以上或湿度持续偏高：200
   - 暴雨、特大暴雨、台风、洪水或连续 7 天以上：300
5. 调用 get_inventory_snapshot 查看其它仓库存，优先选择可用库存最多的其它仓作为源仓。
6. 生成调拨计划后调用 dispatch_routing_agent 执行。
7. 如果 Dispatch Agent 发现源仓不足，由 dispatch_routing_agent 调用 procurement_agent 补足采购；你不要直接调用 procurement_agent。
8. 不要混用加湿机和除湿机库存。
9. 回答时使用用户输入相同的语言；英文输入就用英文输出。
""",
    tools=[
        get_inventory_snapshot,
        AgentTool(agent=dispatch_routing_agent),
    ],
)


root_agent = Agent(
    name="root_agent",
    model="gemini-2.5-flash",
    description="Supply-chain root agent for weather-driven demand sensing and direct transfer orchestration.",
    instruction="""
你是智能供应链 Root Agent，可以做三类事情：
1. 和用户对话，解释你能做什么。
2. 识别天气需求信号：华东、华北属于上海仓；华南属于广州仓；华中、西北、西南属于成都仓。
   如果用户提到未来一段时间雨量较多、暴雨、连续下雨天数大于 5 天、湿度高等，要判断是否需要触发后续协同。
   如果没有足够信号，只回复没有可用的天气/地区/商品触发条件，不要提“需求激增”。
   对天气需求信号，你应调用 supply_planning_agent，让它决定调拨数量和源仓。
3. 接受直接调拨指令，例如“调拨 300 台加湿机从成都到上海”。
   对直接调拨，先调用 parse_transfer_request 解析 source/target/sku/qty。
   如果解析成功，调用 dispatch_routing_agent 执行调拨。
4. 回复时使用用户输入相同的语言；如果用户使用英文，就用英文回答，避免把 replay 提示和 root agent 回复混成中文。

重要约束：
- 不要把加湿机 SKU-HUMID-H1 和除湿机 SKU-DEHUM-X9 的库存混在一起。
- 如果只是询问能力，直接回答能力清单，不调用调拨工具。
- 如果信息不足，先问清楚源仓、目标仓、商品和数量。
- 所有实际库存修改必须交给 dispatch_routing_agent 完成。
""",
    tools=[
        parse_transfer_request,
        AgentTool(agent=supply_planning_agent),
        AgentTool(agent=dispatch_routing_agent),
    ],
)
