# 第 22 章 符号表

## 一眼找到读法 {#symbols}

不要一次背完。先找你正在读的公式，再对照这个表。每行最后的链接通往原公式、数值例子或方法出处。

| 符号 | 读法和含义 | 常用单位、场景 |
|---|---|---|
| $\alpha,\beta,\alpha'$ | 阿尔法、贝塔、阿尔法撇 | [钛合金里的相](02-printing.md#laths)，这里不表示角 |
| $\sigma,\sigma_{yy}$ | 西格玛，平均应力与当地指定方向的正应力 | MPa，[由远到近](06-intensity.md#field) |
| $F,A_0$ | 拉力、初始横截面积 | N、平方毫米，[力除以面积](03-slip.md#stress) |
| $L,L_0,\varepsilon$ | 现在的长度、原长、伊普西隆代表应变 | 两长度单位一致，应变无单位，[量伸长](03-slip.md#strain) |
| $\phi,\lambda,\tau$ | 斐、拉姆达、陶，前两个是角，后一个是分解剪应力 | 度、度、MPa，[看图认角](03-slip.md#schmid) |
| $m_s$ | 施密德因子 | 无单位，[一个面和一个方向一组](03-slip.md#schmid) |
| $\sigma_{\max},\sigma_{\min}$ | 一轮最高、最低应力 | MPa，[读循环](04-cycles.md#ratio) |
| $\Delta\sigma,\sigma_a,R$ | 应力范围、应力幅、应力比 | MPa、MPa、无单位，[范围是幅的两倍](04-cycles.md#ratio) |
| $K,K_I,K_{II},K_{III}$ | 应力强度因子，按张开、滑移、撕裂分量记录 | 兆帕乘根号米，[三种运动](06-intensity.md#modes) |
| $Y,\pi,r$ | 几何修正系数、圆周率、到裂尖距离 | 前两个无单位，最后一个常用米，[近尖端公式](06-intensity.md#field) |
| $a,c$ | 裂纹尺寸、长半轴 | [形状解](12-ellipse.md#ideal)中 $a$ 是短半轴，其他地方可能是半长、半径或深度 |
| $K_{\max},K_{\min},\Delta K$ | 强度因子峰值、谷值、德尔塔 K 即两者之差 | [单位与压缩段约定](07-growth.md#delta) |
| $K_{\mathrm{op}},\Delta K_{\mathrm{eff}}$ | 重新打开时的水平、有效范围 | 与 $K$ 同单位，[裂面接触](07-growth.md#closure) |
| $\Delta K_{\mathrm{th}}$ | 给定条件下的扩展门槛范围 | 与 $K$ 同单位，[不能照搬到短裂纹](07-growth.md#paris) |
| $N,\Delta N$ | 循环计数、两个记录点之间的循环数 | 次，[这里的 N 不表示牛顿](04-cycles.md#ratio) |
| $da/dN,\Delta a$ | 裂纹增长率、一个区间的尺寸增量 | 米每循环、米，[端点差分](07-growth.md#rate) |
| $C,m$ | Paris 系数、Paris 指数 | 系数的单位取决于所用速度和强度单位及指数，指数无量纲。[公式和算例](07-growth.md#paris) |
| $s,v_n,\bar v_n,\Delta\ell_n$ | 沿前缘的位置、法向速度、区间平均法向速度、法向间距 | 可用毫米定位、纳米每循环报速度、微米报间距。[量距离](15-study.md#measure) |
| $r_{p,\mathrm{cyc}}$、$d_{\mathrm{col}}$、$\eta$ | 依次为循环塑性区尺寸、集束尺寸、前者除以后者的比值（伊塔） | 两个尺寸先统一单位。[比较尺度](11-evidence.md#zone) |
| $A,B,P,\varphi,x,y$ | 长轴端、短轴端、移动点、椭圆参数角、两坐标 | [跟着 P 绕一圈](12-ellipse.md#angle) |
| $a_0,c_0$ | 初始短、长半轴 | [轴端推进算例](12-ellipse.md#axis) |
| $F,O,B,D,H$ | 待确定的函数、取向、相界、损伤、历程 | 只在[概念框架](14-local.md#feedback)里这样用，字母按本章语境解释 |

## 读两篇王晓波论文时容易重名的符号 {#wang-symbols}

| 符号 | 在这两篇里怎么读 | 例子和位置 |
|---|---|---|
| S、T、L | 原图 1 的三个取样轴，S 对 Z，T 对 Y，L 对 X | T–S 先读法向再读前进方向。[摆试样](09-wang.md#cuts) |
| $W,B,a_0$ | 试片宽度、厚度、初始缺口长度 | 名义值 60、13、27 mm。这里的下标 0 指加工缺口。[尺寸表](09-wang.md#load) |
| $R,R_a$ | 前者在加载段是谷值与峰值之比，后者表示轮廓的平均粗糙度 | [常规加载](09-wang.md#load)取 0.1，[粗糙度](09-wang.md#roughness)用 μm。原表 3 的末栏也叫 R，属于拟合结果 |
| HV、kN、Hz | 维氏硬度记号、千牛顿、赫兹 | [压痕](09-wang.md#hardness)与[试验载荷](09-wang.md#load)。1 kN 是 1 000 N，10 Hz 是每秒 10 次 |
| $A,\Delta K_{\mathrm{eq}}$ | 孔的二维等效面积、按孔估计的应力强度因子范围 | 面积用平方米，结果用兆帕乘根号米。[1 号孔复算](17-reading-a.md#equiv) |
| Ⅰ、Ⅱ、Ⅲ-a、Ⅲ-b | 2019 年论文的孔边起裂模式 | 小孔、中孔和两类大孔。[与力学开裂分量分开读](17-reading-a.md#pore-modes) |

## 碰到单位先做哪一步 {#units}

- 一米分成 1 000 毫米，1 毫米是 1 000 微米，1 微米是 1 000 纳米。长度写进[强度公式](06-intensity.md#geometry)之前先统一到米。
- 例如 30 μm 是 0.030 mm，也是 0.000030 m。除以 10 000 次得到每循环 3 nm。再回到[第 15 章](15-study.md#measure)看分母怎么数。
- 根号米的“根号”作用在长度上。毫米换算到米除以一千，根号毫米换算到根号米却只除以一千的平方根，约 31.6。[第 6 章](06-intensity.md#geometry)
- 看到 $10^{-3}$ 就把 1 除以 1 000 得 0.001。看到 $\approx$ 就读“约等于”。看到函数括号，例如 $K_I(s)$，就问“在前缘哪一个位置取值”。[第 6 章](06-intensity.md#along)
