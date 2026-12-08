---
title: "Ghi chú: hostile fixture"
tags: [ninote, test]
id: 01JF000000000000000000TEST
---

# Tiêu đề tiếng Việt — có dấu 🚀

Setext Heading
==============

Đoạn văn có **đậm**, __đậm kiểu khác__, *nghiêng*, _nghiêng khác_, `code`, ~~gạch~~ và ==highlight== cùng {++critic++}.  
Dòng trên kết thúc bằng hai dấu cách (hard break).\
Dòng này kết thúc bằng backslash hard break.
Trailing whitespace ở đây:   

* bullet dấu sao
* item hai
   * nested lệch 3 spaces
       - nested sâu 7 spaces
+ dấu cộng mở list mới

1) ordered kiểu paren
2) hai
10. số lẻ bắt đầu từ 10
11. mười một

- [ ] task chưa xong
- [x] task xong
- [X] task X hoa

| Trái | Giữa | Phải |
|:-----|:----:|-----:|
| a | **b** | `c\|d` |
|e|f|g|

Link [inline](https://example.com "title") và [reference][ref-1] và [collapsed][] và <https://autolink.vn>.
![ảnh](./assets/img.png){width=50%}

[ref-1]: https://example.com/ref  'Single quoted title'
[collapsed]: <https://example.com/a b>

Footnote ở đây[^1] và inline^[inline note].

[^1]: Nội dung footnote
    với dòng thứ hai thụt lề.

<div align="center" data-x='1'>
  <b>Raw HTML block</b>
</div>

<!-- comment HTML -->

Inline <kbd>Ctrl</kbd>+<kbd>S</kbd> và &nbsp;&copy; entity và \*escaped\*.

```ts {1,3} title="a.ts"
const x: number = 1;   
// trailing spaces trong code
```

~~~
tilde fence
~~~

    indented code block

> Quote
> > nested quote
> - list trong quote

> [!NOTE]
> GitHub alert

$$
E = mc^2
$$

Inline math $a^2$ và [[Wiki Link]] và [[Trang|alias]] và #tag và @mention.

***
- - -
___

Term
: definition list

Kết thúc không có newline cuối