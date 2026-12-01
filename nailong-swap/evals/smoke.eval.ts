import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description:
    "With no picture of a person, anime character, or animal, the agent does not edit.",
  async test(t) {
    await t.send("帮我把图里的人换成奶龙。");
    t.succeeded();
    t.notCalledTool("generateImage");
    t.check(
      t.reply,
      includes(
        /没有[^。\n]{0,24}(图|人|角色|动物)|未编辑|不编辑|不会编辑|没有编辑|请[^。\n]{0,24}(图|上传|发送|附)|no image|did not edit|will not edit|cannot see an image/i,
      ),
    );
  },
});
