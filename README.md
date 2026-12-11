# DMZ地图

哈金战术地图使用仓库内的 Leaflet、底图瓦片、图标和标记数据。无需构建，页面运行时只请求站点自身的文件。标记会在页面重新可见时刷新，也可以点击「刷新」手动更新。打开标记后，可复制地址栏中带有 `#marker=<id>` 的链接。

## 坐标和网格

底图在原生缩放级别 4 下为 4096 × 4096 像素。左上角是原点，`x` 向右增加，`y` 向下增加。页面使用 `L.CRS.Simple` 和 `map.unproject([x, y], 4)` 把像素坐标转换为地图坐标。

网格列 A 至 J 从西向东，行 1 至 9 从北向南。A1 左上角是 `(710, 990)`，每格边长 268 像素。列索引 `c` 从 0 开始，行号 `r` 从 1 开始，单元格左上角为 `(710 + 268*c, 990 + 268*(r-1))`。只有 `grid` 的标记会显示在该格中心。在列表的搜索框输入完整网格编号（例如 H6），可定位并短暂高亮该格。

## 管理标记

在仓库根目录运行以下命令，使用 Python 3 标准库即可。

```sh
python3 add_marker.py add --id locker --name '储物柜钥匙' --type key --grid H6 --note '位于停车场下层'
python3 add_marker.py add --id supply --name '补给箱' --type item --grid H6 --dx 0.25 --dy 0.75
python3 add_marker.py add --id entrance --name '入口' --type other --x 2608 --y 2425
python3 add_marker.py add --id boss --name '首领' --type boss --grid J9 --dry-run
python3 add_marker.py list
python3 add_marker.py remove locker
```

重复使用同一个 ID 会更新该标记。更新日期按日本东京日期记录。使用像素坐标时，脚本会自动计算网格，网格范围外记为空字符串。`--dx` 和 `--dy` 分别表示从格子左边和上边起算的比例，范围为 `[0, 1)`，默认都是 0.5。

`add` 和 `remove` 支持 `--dry-run`，会输出预览 JSON。加上 `--push` 会提交 `markers.json` 并推送当前 Git 分支。两者同时使用时只预览。

## 本地预览和部署

在仓库根目录运行 `python3 -m http.server 8000`，再打开浏览器访问本地端口 8000。

将整个站点目录（包括 `.nojekyll`、`vendor/`、`tiles/`、`icons/` 和 `markers.json`）部署为 GitHub Pages 的发布目录。页面和清单均使用相对路径，可部署在 `/dmz-map/` 等子路径。中国大陆访问取决于托管站点的连通性，也可以将同一套文件部署到当地可访问的静态主机。

## 添加到主屏幕

在 iPhone 或 iPad 上，用 Safari 打开站点，在分享菜单中选择「添加到主屏幕」。在 Android 上，打开浏览器菜单，选择「安装应用」或「添加到主屏幕」（选项因浏览器而异）。主屏幕入口仍需连接到站点以加载页面和最新标记。

## 底图和署名

底图为 Call of Duty 官方哈金战术地图 © Activision，经 dmztracker.com 获取。坐标网格为社区拟合，仅供参考，格线附近可能有少许偏差。

## English

Serve this folder over HTTP or publish it as a GitHub Pages site. All runtime assets use relative paths. Marker coordinates are pixels on the 4096 × 4096 image, measured right and down from its top-left corner. Use the Python CLI examples above to manage markers. Use your browser’s Add to Home Screen option where available. Base map © Activision, via dmztracker.com. The community-fitted grid is approximate near cell boundaries.
