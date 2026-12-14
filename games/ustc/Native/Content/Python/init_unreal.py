"""Create a reusable PBR master on first editor launch. No Python runtime in the game."""
import unreal as ue

folder = '/Game/WalkMaterials'
name = 'M_Campus'
path = folder + '/' + name
if not ue.EditorAssetLibrary.does_asset_exist(path):
    tools = ue.AssetToolsHelpers.get_asset_tools()
    mat = tools.create_asset(name, folder, ue.Material, ue.MaterialFactoryNew())
    lib = ue.MaterialEditingLibrary
    mat.set_editor_property('two_sided', True)
    def parameter(key, default, output, y):
        vector = isinstance(default, ue.LinearColor)
        kind = ue.MaterialExpressionVectorParameter if vector else ue.MaterialExpressionScalarParameter
        node = lib.create_material_expression(mat, kind, -370, y)
        node.set_editor_property('parameter_name', key)
        node.set_editor_property('default_value', default)
        lib.connect_material_property(node, '', output)
    mp = ue.MaterialProperty
    parameter('Tint', ue.LinearColor(0.7, 0.7, 0.7, 1.0), mp.MP_BASE_COLOR, -190)
    parameter('Rough', 0.72, mp.MP_ROUGHNESS, 40)
    parameter('Metal', 0.0, mp.MP_METALLIC, 175)
    parameter('Glow', ue.LinearColor(0.0, 0.0, 0.0, 1.0), mp.MP_EMISSIVE_COLOR, 310)
    lib.recompile_material(mat)
    ue.EditorAssetLibrary.save_loaded_asset(mat, False)
