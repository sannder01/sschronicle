# Как собрать картинки мира заново

Здесь скрипты, которыми рисуются комнаты. Сами модели и текстуры в репозиторий не кладём, они большие. Их скачивает скрипт.

## Инструменты

Blender 4.5.18 LTS (`sha256 1109ac2261edee8d1074283ddefc6f150a7590e1d6c73ac00144ce64cc81ffad`, сверить с файлом на сайте Blender):

```bash
curl -LO https://download.blender.org/release/Blender4.5/blender-4.5.18-linux-x64.tar.xz && mkdir -p /opt/blender && tar -xf blender-4.5.18-linux-x64.tar.xz -C /opt/blender --strip-components=1
```

Библиотеки для рисования поверх рендера:

```bash
pip install numpy pillow scipy numba opencv-python-headless OpenEXR
```

Папки для исходников и результата задаются переменными `WORLD_ASSETS` и `WORLD_OUT`. Держать их вне репозитория.

## Модели и текстуры Poly Haven (CC0)

```bash
python3 -I scripts/world/fetch_assets.py "$WORLD_ASSETS" model:ArmChair_01:2k model:GreenChair_01:2k model:brass_candleholders:2k model:brass_goblets:2k model:Lantern_01:2k model:wooden_lantern_01:2k model:wicker_basket_01:2k model:wooden_bucket_01:2k model:lion_head:2k model:magnifying_glass_01:2k model:pocket_watch:2k model:treasure_chest:2k model:fancy_picture_frame_01:2k model:dry_branches_medium_01:2k model:wooden_bowl_02:2k model:lantern_chandelier_01:2k model:seadogs_compass:2k
```

```bash
python3 -I scripts/world/fetch_assets.py "$WORLD_ASSETS" tex:rustic_stone_wall:2k tex:castle_wall_slates:2k tex:monastery_stone_floor:2k tex:slate_floor_02:2k tex:plaster_stone_wall_01:2k tex:clay_plaster:2k tex:wood_table_worn:2k tex:wood_table:2k tex:wood_planks:2k tex:dark_wood:2k tex:rough_wood:2k tex:brown_leather:2k tex:fabric_leather_01:2k tex:fabric_leather_02:2k tex:velour_velvet:2k tex:jolcham_oak_bark_01:2k tex:rust_coarse_01:2k tex:rough_linen:2k
```

Авторы: Rob Tuytel, Amal Kumar, Dimitrios Savva, Rico Cilliers, Charlotte Baglioni, Jenelle van Heerden, Dario Barresi, Guillaume Monsergent. Точный автор каждой модели есть в `https://api.polyhaven.com/info/<id>`; всё, что попало на сайт, записывать в `components/vendor/LICENSES.md`.

## Другие источники

- ambientCG, CC0: `https://ambientcg.com/get?file=<имя>.zip`. Отобраны `Leather014_4K-JPG`, `Paper001_4K-JPG`, `Paper002_4K-JPG`, `Paper006_4K-JPG`, `Paper005_2K-JPG`, `Snow010A_2K-JPG`.
- Ковёр: Cleveland Museum of Art, CC0, казахский ковёр 1800–1850, <https://clevelandart.org/art/1989.473>, картинка `https://openaccess-cdn.clevelandart.org/1989.473/1989.473_print.jpg`.
- Астролябия для кабинета: The Met, CC0, <https://www.metmuseum.org/art/collection/search/923639>.

## Что надо знать про исходники

- У `kit.py` развёртка в метрах, а волокно дерева идёт вдоль U. У текстур `rough_wood`, `fine_grained_wood`, `weathered_planks`, `medieval_wood` волокно вдоль V, их поворачивать на 90°.
- Повтор текстуры в метрах: `wood_table_worn` 0.55, `wood_table` 1, `wood_planks` 1.5, `dark_wood` 2, `rustic_stone_wall` 1.52, `castle_wall_slates` 2.5, `monastery_stone_floor` 1.8, `slate_floor_02` 2, `plaster_stone_wall_01` 2.3, `clay_plaster` 2, `brown_leather` 0.4, `fabric_leather_02` 0.5, `rough_wood` 0.5.
- `brass_candleholders`: `_01` одна свеча (x от −0.45 до −0.35), `_02` три свечи по центру, 0.40 в высоту, `_03` большой, 0.84. У подсвечников уже есть нарисованное пламя, его спрятать: огонь живой, на сайте.
- Размеры, м: `ArmChair_01` 0.85×0.77×1.07, `GreenChair_01` 0.67×0.66×1.06, `lion_head` 0.32×0.21×0.44, `treasure_chest` 0.96×0.52×0.62, `wicker_basket_01` 0.38×0.30×0.12.

## Запуск

```bash
/opt/blender/blender -b -P scripts/world/<комната>.py -- <команда>
```

Скорость без видеокарты на 4 ядрах: около 0.8 млн лучей в секунду. По этому замеру кадр 2560×1600 при 48 лучах займёт от 4 минут, сложная комната дольше. Запускать в фоне.
