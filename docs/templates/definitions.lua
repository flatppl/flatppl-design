-- Export the HTML reference tables after html-anchors.lua has assigned IDs.
-- Keep the original spelling, including distinct names such as Beta and beta.
local stringify = pandoc.utils.stringify
local definitions = {}
local section, chapter
local prefix = ""

local function plain(blocks)
  local text = pandoc.Blocks(blocks):walk({
    Math = function(math) return pandoc.Str("$" .. math.text .. "$") end
  })
  return stringify(text):gsub("%s+", " ")
end

local function add(signature, description, target)
  local name = signature:match("^([%a_][%w_]*)")
  definitions[prefix .. name] = {
    signature = signature, description = description, targetId = target or section,
  }
end

local function reference_table(t)
  local head = t.head.rows[1]
  if not head or #head.cells < 3 then return end
  local kind = stringify(head.cells[1].contents)
  local args = stringify(head.cells[2].contents)
  if not (kind == "Distribution" or kind == "Name" or
          ((kind == "Function" or kind == "Construct") and args == "Arguments")) then return end
  for _, body in ipairs(t.bodies) do
    for _, row in ipairs(body.body) do
      local cells = row.cells
      local target
      cells[1].contents = cells[1].contents:walk({
        traverse = "topdown",
        Link = function(link) target = link.target:match("^#(.+)") end,
        Code = function(code)
          local name = code.text
          if not name:match("^[%a_][%w_]*$") then return end
          -- If the table itself is the reference, give the name a stable
          -- link. Prefix it to distinguish gamma(x) from the distribution.
          if not target then code.identifier = "builtin-" .. prefix .. name end
          local signature = name
          if kind ~= "Name" then signature = name .. "(" .. stringify(cells[2].contents) .. ")" end
          local description = kind == "Distribution" and ("Support: " .. plain(cells[4].contents))
            or plain(cells[3].contents)
          add(signature, description, target or code.identifier)
          return code
        end
      })
    end
  end
end

-- These operations have prose definitions instead of table rows.
local operations = {
  elementof = "internal-parameters-and-external-inputs",
  external = "internal-parameters-and-external-inputs",
  lawof = "sec:lawof", kernelof = "sec:kernelof",
  reduce = "reductions", scan = "reductions", aggregate = "sec:aggregate",
  metricsum = "sec:metricsum", load_module = "sec:modules",
  broadcast = "sec:broadcasting", broadcasted = "sec:broadcasting",
  fchain = "function-composition-and-annotation", bijection = "function-composition-and-annotation",
}

local function prose(block)
  local text = plain({block})
  if section == "application-and-reification" then
    local reifies = text:match("^functionof (reifies .-%.) ")
    if reifies then add("functionof(x, ...)", reifies, "sec:functionof") end
    local draw = text:match("while draw (introduces .-%.) ")
    if draw then add("draw(M)", draw) end
  elseif section == "fundamental-measures" then
    local density = text:match("(densityof%b() and logdensityof%b() .+)")
    if density then
      for signature in density:gmatch("([%a]+%b())") do add(signature, density) end
    end
  elseif section == "records" and text:match("^Records comprise") then
    add(text:match("record%b()"), text:match("^(.-)%, written"))
  elseif section == "tables" and text:match("^Tables are datasets") then
    add("table(...)", text:match("^(.-%.) "))
  elseif section == "sec:std-modules" then
    local sentence = text:match("^(Standard modules .-standard_module%b()%.)")
    if sentence then add(sentence:match("standard_module%b()"), sentence) end
  elseif section == "sets" then
    local signature, description = text:match("%. ([%a_]+%b()) (.+)")
    if signature then
      local target = section
      block:walk({Span = function(span)
        if span.identifier ~= "" then target = span.identifier end
      end})
      add(signature, description:match("^(.-%.) ") or description:gsub(":$", ""), target)
    end
  end
  -- The broadcast paragraph starts with two equivalent signatures.
  if section == "sec:broadcasting" then text = text:gsub("^broadcast%b() or ", "") end
  local signature, name, rest = text:match("^(([%a_][%w_]*)%b()) (.+)")
  if not name then return end
  local entry = definitions[prefix .. name]
  rest = rest:gsub("^— ", "")
  local sentence = rest:match("^(.-%.) ") or rest
  if not entry and operations[name] == section then
    add(signature, sentence:match("^(.-); ") or sentence)
  elseif entry and entry.description:match("^Support: ") then
    block:walk({Span = function(span)
      if span.identifier == entry.targetId then entry.description = sentence end
    end})
  end
end

function Pandoc(doc)
  for i, block in ipairs(doc.blocks) do
    if block.tag == "Header" then
      section = block.identifier
      if block.level == 2 then chapter = section end
      if chapter == "sec:example" then break end
      -- Module members can share a name (e.g. chebyshev).
      if chapter == "sec:standard-modules" and block.level == 3 then
        prefix = section:gsub("^module%-", "") .. "."
      end
    elseif block.tag == "Table" then
      reference_table(block)
      doc.blocks[i] = block
    elseif block.tag == "Para" or block.tag == "BulletList" then
      pandoc.Blocks({block}):walk({Para = prose, Plain = prose})
    end
  end
  local file = assert(io.open("build/definitions.json", "w"))
  file:write(pandoc.json.encode(definitions), "\n")
  file:close()
  return doc
end
