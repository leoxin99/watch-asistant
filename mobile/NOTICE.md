# 来源与许可 · Notices

## Code

Wrist / 腕记 is part of [Watch Assistant](https://github.com/leoxin99/watch-asistant). Copyright © 2026 leoxin99. Original code is licensed under the [MIT License](LICENSE). The project adapts the local archive utilities, exercise mappings, fjord artwork and meal prototype into a shared library, native clients and a private service. The public repository may be at a different revision.

## Anatomical illustration

**BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.**

[Source database](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) · [Source license](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Parts of the BodyParts3D 4.0 IS-A OBJ right-side mesh were selected, simplified, quantized, mirrored and tinted. Additional support shapes and illustrative muscle geometry include the rectus abdominis and latissimus dorsi. The derivative appears in `shared/lib/anatomy.mjs`, `shared/lib/geometry.mjs`, `miniprogram/lib/atlas.js`, the SceneKit and WebGL views, screenshots and offline demo. Retain attribution, source, license and change notices when redistributing these materials. Changes have no endorsement from the original publisher.

肌群图用于解释动作可能涉及的部位。颜色不能衡量某个人的力量差异、局部疲劳、疼痛或损伤。转载图片、演示文件或应用时请保留出处、改动与 CC BY 4.0 说明。

## Other material and services

- The sample meal illustration in `miniprogram/assets/meal.webp` was generated for the concept. All example records, nutrition values and test identifiers are synthetic.
- The downloadable preview contains output produced by the MIT-licensed `miniprogram-compiler`. See the included [license](scripts/preview/COMPILER-LICENSE.txt). The developer tools are separate dependencies with their own terms.
- Selected FIT identifiers are used for interoperability. [Garmin FIT documentation](https://developer.garmin.com/fit/get-the-sdk/) covers the format. No proprietary exercise catalogue or Garmin SDK is included.
- Apple, Garmin, WeChat and Boohee are named for compatibility. No vendor endorsement, paid API access, sublicence to commercial datasets, Apple signing identity or WeChat account is provided. Review the [Boohee service terms](https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_service) and applicable platform rules before enabling a public service.


## USDA FoodData Central

`cloudfunctions/wristMeal/foods.json` contains 20 **reference** foods from USDA Agricultural Research Service, [FoodData Central, SR Legacy](https://fdc.nal.usda.gov/download-datasets). The original descriptions and FDC IDs are included. Chinese labels, the selection and processing are by this project. Public-domain data, no USDA endorsement. See the [USDA data policy](https://fdc.nal.usda.gov/data-documentation.html). Nutrition values in the example diary remain synthetic.

The optional cloud function installs `jpeg-js` (BSD-3-Clause) and `wx-server-sdk` under their respective licenses. See each installed package for licensing and platform terms.
