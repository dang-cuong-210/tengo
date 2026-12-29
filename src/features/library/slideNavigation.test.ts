import { describe, it, expect } from "vitest";
import { adjacentId, slideSource, slideIds, slideWindow, slideSearchKey, swipeDirection } from "./slideNavigation";
const id = "11111111-1111-4111-8111-111111111111";
describe("knowledge slide navigation", () => {
  it("keeps source category and filters, and accepts only library list routes", () => {
    expect(slideSource("/library/category/vocabulary?sort=oldest&kind=grammar&favorite=1&tag=" + id))
      .toMatchObject({type:"items",kind:"vocabulary",filters:{sort:"oldest", favorite:true, tagIds:[id]}});
    expect(slideSource("/library/collections/" + id)).toMatchObject({type:"collection",id});
    for (const path of ["//evil.test/library","/library/items/" + id,"/library/category/bad","/library/collections/bad","/library/export","/library#bad"]) expect(slideSource(path)).toBeNull();
  });
  it("moves through unique neighbors without wrapping and survives a removed current item", () => {
    expect(adjacentId(["a","b","c"],"b",1)).toBe("c");
    expect(adjacentId(["a","b","c"],"a",-1)).toBeUndefined();
    expect(adjacentId(["a","c"],"b",1,["a","b","c"])).toBe("c");
    expect(adjacentId(["a","c"],"b",-1,["a","b","c"])).toBe("a");
    expect(adjacentId(["a","c"],"unknown",1)).toBeUndefined();
    expect(slideIds([id,id,"invalid"])).toEqual([id]);
    const ids = Array.from({length:100},(_,i)=>String(i));
    expect(slideWindow(ids,"50")).toHaveLength(61);
  });
  it("normalizes Vietnamese and pinyin without removing Japanese voicing", () => {
    expect(slideSearchKey("  ĐỌC   chữ Hán ")).toBe("doc chu han");
    expect(slideSearchKey("Zhōng wén")).toBe("zhong wen");
    expect(slideSearchKey("ｶﾞｯｺｳ")).toBe("ガッコウ");
    expect(slideSearchKey("が")).not.toBe(slideSearchKey("か"));
    expect(slideSearchKey("中文 學")).toBe("中文 學");
  });
  it("distinguishes deliberate horizontal swipes from scrolling, tapping and holding", () => {
    const start = {x:180,y:200,time:0,id:0};
    expect(swipeDirection(start,70,205,200)).toBe(1);
    expect(swipeDirection(start,290,195,200)).toBe(-1);
    expect(swipeDirection(start,130,200,200)).toBeNull();
    expect(swipeDirection(start,70,400,200)).toBeNull();
    expect(swipeDirection(start,70,200,1000)).toBeNull();
    expect(swipeDirection({...start,cancelled:true},70,200,200)).toBeNull();
  });
});
